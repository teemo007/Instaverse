// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { afterEach, describe, expect, it, vi } from "vitest";

import { authReducer, sessionExpired } from "../auth/authSlice";
import { commentsReducer } from "../comments/commentsSlice";
import { friendsReducer } from "../friends/friendsSlice";
import { notificationsReducer } from "../notifications/notificationsSlice";
import { storiesReducer } from "../stories/storiesSlice";
import { chatMiddleware } from "./chatMiddleware";
import {
  fetchInboxRequest,
  fetchMessagesRequest,
  markReadRequest,
  openConversationRequest,
  sendMessageRequest,
} from "./chatApi";
import type { ConversationSummary } from "./chat.types";
import {
  chatReducer,
  fetchInbox,
  loadOlderMessages,
  MAX_CATCH_UP_PAGES,
  markVisibleRead,
  openConversation,
  retryMessage,
  selectUnreadTotal,
  sendNewMessage,
  syncThread,
} from "./chatSlice";
import { CONVERSATION, ME, PEER, chatMessage, summary } from "./chatTestData";

vi.mock("./chatApi", () => ({
  MESSAGE_PAGE_SIZE: 30,
  SEND_TIMEOUT_MS: 15_000,
  fetchInboxRequest: vi.fn(),
  fetchMessagesRequest: vi.fn(),
  markReadRequest: vi.fn(),
  openConversationRequest: vi.fn(),
  sendMessageRequest: vi.fn(),
}));

afterEach(() => {
  vi.clearAllMocks();
});

const makeStore = () =>
  configureStore({
    reducer: {
      auth: authReducer,
      stories: storiesReducer,
      notifications: notificationsReducer,
      comments: commentsReducer,
      friends: friendsReducer,
      chat: chatReducer,
    },
    middleware: (getDefault) => getDefault().concat(chatMiddleware),
    preloadedState: {
      auth: {
        user: { _id: ME, username: "Me", email: "me@example.com" },
        csrfToken: "csrf",
        status: "succeeded" as const,
        initialized: true,
        error: null,
      },
    },
  });

const thread = (store: ReturnType<typeof makeStore>) =>
  store.getState().chat.threads[CONVERSATION];
// The page argument of the nth (1-based) or last fetch.
const page = (call?: number) => {
  const calls = vi.mocked(fetchMessagesRequest).mock.calls;
  return calls[(call ?? calls.length) - 1][1];
};
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => chatMessage(from + index));

describe("chatSlice", () => {
  it("loads the newest page, then polls after the cursor", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(5, 8));
    await store.dispatch(syncThread(CONVERSATION));
    expect(page()).toEqual({});
    expect(thread(store).syncedThrough).toBe(8);
    expect(thread(store).hasOlder).toBe(true);

    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([chatMessage(8), chatMessage(9)]);
    await store.dispatch(syncThread(CONVERSATION));
    expect(page()).toEqual({ after: 8 });
    expect(thread(store).messages.map((message) => message.sequence)).toEqual([5, 6, 7, 8, 9]);
  });

  it("keeps reading full pages in one poll", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([]);
    await store.dispatch(syncThread(CONVERSATION));
    vi.mocked(fetchMessagesRequest)
      .mockResolvedValueOnce(range(1, 30))
      .mockResolvedValueOnce(range(31, 32));
    await store.dispatch(syncThread(CONVERSATION));
    expect(page(3)).toEqual({ after: 30 });
    expect(thread(store).syncedThrough).toBe(32);
    expect(thread(store).hasOlder).toBe(false);
  });

  it("does not move the cursor past a peer message the poll has not seen", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(1, 3));
    await store.dispatch(syncThread(CONVERSATION));

    // The peer's message 4 landed before ours, which the server numbers 5.
    vi.mocked(sendMessageRequest).mockImplementation(async (_, body) =>
      chatMessage(5, { sender: ME, ...body }),
    );
    await store.dispatch(sendNewMessage(CONVERSATION, "hello"));
    expect(thread(store).syncedThrough).toBe(3);
    expect(thread(store).pending).toEqual([]);

    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([
      chatMessage(4),
      chatMessage(5, { sender: ME, text: "hello" }),
    ]);
    await store.dispatch(syncThread(CONVERSATION));
    expect(page()).toEqual({ after: 3 });
    expect(thread(store).messages.map((message) => message.sequence)).toEqual([1, 2, 3, 4, 5]);
  });

  it("confirms a pending message when a poll returns it", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([]);
    await store.dispatch(syncThread(CONVERSATION));
    let finishSend: (value: never) => void = () => undefined;
    vi.mocked(sendMessageRequest).mockReturnValue(
      new Promise((_, rejectSend) => {
        finishSend = rejectSend;
      }),
    );
    void store.dispatch(sendNewMessage(CONVERSATION, "hi"));
    const [pending] = thread(store).pending;
    expect(pending.status).toBe("sending");

    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([
      chatMessage(1, { sender: ME, clientMessageId: pending.clientMessageId, text: "hi" }),
    ]);
    await store.dispatch(syncThread(CONVERSATION));
    expect(thread(store).pending).toEqual([]);
    expect(thread(store).messages).toHaveLength(1);
    finishSend({ message: "late" } as never);
  });

  it("retries a failed message with the same client id", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([]);
    await store.dispatch(syncThread(CONVERSATION));
    vi.mocked(sendMessageRequest).mockRejectedValueOnce({ message: "Network Error" });
    await store.dispatch(sendNewMessage(CONVERSATION, "hi"));
    const [failed] = thread(store).pending;
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("Not sent. Check your connection and retry.");

    vi.mocked(sendMessageRequest).mockImplementationOnce(async (_, body) =>
      chatMessage(1, { sender: ME, ...body }),
    );
    await store.dispatch(retryMessage(CONVERSATION, failed));
    const calls = vi.mocked(sendMessageRequest).mock.calls;
    expect(calls[1][1]).toEqual(calls[0][1]);
    expect(thread(store).pending).toEqual([]);
    expect(thread(store).messages[0].text).toBe("hi");
  });

  it("closes the conversation when the server reports it unavailable", async () => {
    const store = makeStore();
    vi.mocked(fetchInboxRequest).mockResolvedValueOnce([summary({ unreadCount: 2 })]);
    await store.dispatch(fetchInbox());
    expect(selectUnreadTotal(store.getState())).toBe(2);

    vi.mocked(fetchMessagesRequest).mockRejectedValueOnce({
      message: "Conversation unavailable.",
      status: 404,
    });
    await store.dispatch(syncThread(CONVERSATION));
    expect(thread(store).unavailable).toBe(true);
    expect(store.getState().chat.inbox).toEqual([]);
    expect(selectUnreadTotal(store.getState())).toBe(0);
  });

  it("loads older messages before the first one", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(31, 60));
    await store.dispatch(syncThread(CONVERSATION));
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(1, 30));
    await store.dispatch(loadOlderMessages(CONVERSATION));
    expect(page()).toEqual({ before: 31 });
    expect(thread(store).messages).toHaveLength(60);
    expect(thread(store).messages[0].sequence).toBe(1);
    expect(thread(store).hasOlder).toBe(false);
  });

  it("sends one receipt at a time and keeps a stale inbox count at zero", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(1, 3));
    await store.dispatch(syncThread(CONVERSATION));
    vi.mocked(markReadRequest).mockResolvedValue(undefined);

    store.dispatch(markVisibleRead(CONVERSATION, 3));
    store.dispatch(markVisibleRead(CONVERSATION, 2));
    await vi.waitFor(() => expect(thread(store).readThrough).toBe(3));
    store.dispatch(markVisibleRead(CONVERSATION, 3));
    expect(vi.mocked(markReadRequest).mock.calls.map((call) => call[1])).toEqual([3]);

    // An inbox response from before the receipt still counts those messages.
    const lastMessage = { sequence: 3, sender: "peer", text: "x", createdAt: "2026-12-12T10:03:00Z" };
    vi.mocked(fetchInboxRequest).mockResolvedValueOnce([summary({ lastMessage, unreadCount: 3 })]);
    await store.dispatch(fetchInbox());
    expect(selectUnreadTotal(store.getState())).toBe(0);
  });

  it("tries the read receipt again after it fails", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(1, 2));
    await store.dispatch(syncThread(CONVERSATION));
    vi.mocked(markReadRequest).mockRejectedValueOnce({ message: "Network Error" });
    store.dispatch(markVisibleRead(CONVERSATION, 2));
    await vi.waitFor(() => expect(thread(store).readingThrough).toBe(0));
    expect(thread(store).readThrough).toBe(0);
    vi.mocked(markReadRequest).mockResolvedValueOnce(undefined);
    store.dispatch(markVisibleRead(CONVERSATION, 2));
    expect(markReadRequest).toHaveBeenCalledTimes(2);
  });

  it("stops a catch-up poll after the page limit", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce([]);
    await store.dispatch(syncThread(CONVERSATION));
    let next = 1;
    vi.mocked(fetchMessagesRequest).mockImplementation(async () => {
      const rows = range(next, next + 29);
      next += 30;
      return rows;
    });
    await store.dispatch(syncThread(CONVERSATION));
    expect(fetchMessagesRequest).toHaveBeenCalledTimes(1 + MAX_CATCH_UP_PAGES);
    expect(thread(store).syncedThrough).toBe(30 * MAX_CATCH_UP_PAGES);
  });

  it("keeps a conversation opened after an inbox request started", async () => {
    const store = makeStore();
    let finishInbox: (rows: ConversationSummary[]) => void = () => undefined;
    vi.mocked(fetchInboxRequest).mockReturnValueOnce(
      new Promise((resolve) => {
        finishInbox = resolve;
      }),
    );
    const inbox = store.dispatch(fetchInbox());
    vi.mocked(openConversationRequest).mockResolvedValueOnce(CONVERSATION);
    await store.dispatch(openConversation(PEER));
    finishInbox([]);
    await inbox;
    expect(store.getState().chat.inbox.map((row) => row.id)).toEqual([CONVERSATION]);
    expect(store.getState().chat.threads[CONVERSATION]?.unavailable).not.toBe(true);
  });

  it("closes a listed conversation that drops out of the inbox", async () => {
    const store = makeStore();
    vi.mocked(fetchInboxRequest).mockResolvedValueOnce([summary()]);
    await store.dispatch(fetchInbox());
    vi.mocked(fetchInboxRequest).mockResolvedValueOnce([]);
    await store.dispatch(fetchInbox());
    expect(thread(store).unavailable).toBe(true);
  });

  it("cancels chat requests and clears messages when the session ends", async () => {
    const store = makeStore();
    vi.mocked(fetchMessagesRequest).mockResolvedValueOnce(range(1, 2));
    await store.dispatch(syncThread(CONVERSATION));
    let signal: AbortSignal | undefined;
    vi.mocked(fetchMessagesRequest).mockImplementationOnce(
      (_id, _page, scope) =>
        new Promise((_, rejectFetch) => {
          signal = scope;
          scope?.addEventListener("abort", () => rejectFetch({ message: "canceled" }));
        }),
    );
    const poll = store.dispatch(syncThread(CONVERSATION));
    store.dispatch(sessionExpired());
    await poll;
    expect(signal?.aborted).toBe(true);
    expect(store.getState().chat.threads).toEqual({});
  });

  it("clears everything when the session expires", async () => {
    const store = makeStore();
    vi.mocked(fetchInboxRequest).mockResolvedValueOnce([summary()]);
    await store.dispatch(fetchInbox());
    store.dispatch(sessionExpired());
    expect(store.getState().chat.inbox).toEqual([]);
    expect(store.getState().chat.threads).toEqual({});
  });
});
