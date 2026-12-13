import { chatSignal } from "./chatRequests";
import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";

import type { AppError, AsyncStatus } from "../../api/api.types";
import { normalizeApiError } from "../../api/errors";
import type { AppDispatch, RootState } from "../../app/store";
import { sessionExpired, signOut } from "../auth/authSlice";
import {
  MESSAGE_PAGE_SIZE,
  fetchInboxRequest,
  fetchMessagesRequest,
  markReadRequest,
  openConversationRequest,
  sendMessageRequest,
} from "./chatApi";
import type {
  ChatMessage,
  ConversationSummary,
  PendingMessage,
  SendBody,
} from "./chat.types";

export const MAX_MESSAGE_LENGTH = 2000;
// The server counts code points, so an emoji counts as one character here too.
export const messageLength = (text: string) => Array.from(text).length;
// One poll reads at most this many full pages; the next poll continues.
export const MAX_CATCH_UP_PAGES = 10;

export interface ThreadState {
  // Confirmed messages, ascending by sequence, one per sequence.
  messages: ChatMessage[];
  pending: PendingMessage[];
  status: AsyncStatus;
  error: AppError | null;
  // The highest sequence a GET has returned. Send responses never move it:
  // the server numbers a sent message after anything the peer sent since the
  // last poll, so skipping ahead would lose those messages.
  syncedThrough: number | null;
  hasOlder: boolean;
  loadingOlder: boolean;
  olderError: AppError | null;
  readThrough: number;
  readingThrough: number;
  // Unfriended or blocked: the server answers 404 for this conversation.
  unavailable: boolean;
}

export interface InboxRow extends ConversationSummary {
  // Added by opening a conversation, before any inbox response listed it.
  local?: boolean;
}

export interface ChatState {
  inbox: InboxRow[];
  inboxStatus: AsyncStatus;
  inboxError: AppError | null;
  inboxRequestId: string | null;
  threads: Record<string, ThreadState>;
}

const initialState: ChatState = {
  inbox: [],
  inboxStatus: "idle",
  inboxError: null,
  inboxRequestId: null,
  threads: {},
};

export const emptyThread: ThreadState = {
  messages: [],
  pending: [],
  status: "idle",
  error: null,
  syncedThrough: null,
  hasOlder: false,
  loadingOlder: false,
  olderError: null,
  readThrough: 0,
  readingThrough: 0,
  unavailable: false,
};

type ThunkConfig = { state: RootState; rejectValue: AppError };

const reject = (error: unknown) => normalizeApiError(error);

export const fetchInbox = createAsyncThunk<ConversationSummary[], void, ThunkConfig>(
  "chat/fetchInbox",
  async (_, { rejectWithValue, requestId, signal }) => {
    try {
      return await fetchInboxRequest(chatSignal(requestId, signal));
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const openConversation = createAsyncThunk<string, string, ThunkConfig>(
  "chat/openConversation",
  async (peerId, { rejectWithValue, requestId, signal }) => {
    try {
      return await openConversationRequest(peerId, chatSignal(requestId, signal));
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

interface SyncResult {
  messages: ChatMessage[];
  viewerId: string | undefined;
}

// First call loads the newest page; later calls read everything after the
// cursor, page by page, so a burst of messages arrives in one poll.
export const syncThread = createAsyncThunk<SyncResult, string, ThunkConfig>(
  "chat/syncThread",
  async (conversationId, { getState, rejectWithValue, requestId, signal }) => {
    const state = getState();
    const viewerId = state.auth.user?._id;
    const scope = chatSignal(requestId, signal);
    const cursor = state.chat.threads[conversationId]?.syncedThrough ?? null;
    try {
      if (cursor === null) {
        return { messages: await fetchMessagesRequest(conversationId, {}, scope), viewerId };
      }
      const messages: ChatMessage[] = [];
      let after = cursor;
      for (let page = 0; page < MAX_CATCH_UP_PAGES; page += 1) {
        scope.throwIfAborted();
        const rows = await fetchMessagesRequest(conversationId, { after }, scope);
        messages.push(...rows);
        if (rows.length < MESSAGE_PAGE_SIZE) break;
        const next = rows[rows.length - 1].sequence;
        if (next <= after) throw new Error("Message cursor did not advance.");
        after = next;
      }
      return { messages, viewerId };
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const loadOlderMessages = createAsyncThunk<SyncResult, string, ThunkConfig>(
  "chat/loadOlderMessages",
  async (conversationId, { getState, rejectWithValue, requestId, signal }) => {
    const state = getState();
    const before = state.chat.threads[conversationId]?.messages[0]?.sequence ?? 1;
    try {
      const messages = await fetchMessagesRequest(conversationId, { before }, chatSignal(requestId, signal));
      return { messages, viewerId: state.auth.user?._id };
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
  {
    condition: (conversationId, { getState }) => {
      const thread = getState().chat.threads[conversationId];
      return Boolean(thread?.hasOlder && !thread.loadingOlder && !thread.unavailable);
    },
  },
);

export type SendMessageArgs = { conversationId: string; createdAt: string } & SendBody;

export const sendMessage = createAsyncThunk<ChatMessage, SendMessageArgs, ThunkConfig>(
  "chat/sendMessage",
  async (args, { rejectWithValue, requestId, signal }) => {
    try {
      const { clientMessageId, conversationId } = args;
      const body: SendBody = args.type === "post"
        ? { clientMessageId, type: "post", storyId: args.storyId }
        : { clientMessageId, text: args.text };
      return await sendMessageRequest(conversationId, body, chatSignal(requestId, signal));
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

export const newMessageId = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

export const sendNewMessage = (conversationId: string, text: string) =>
  sendMessage({
    conversationId,
    text,
    clientMessageId: newMessageId(),
    createdAt: new Date().toISOString(),
  });

export const shareWithFriend = (peerId: string, storyId: string, clientMessageId: string) =>
  async (dispatch: AppDispatch, getState: () => RootState) => {
    const session = getState().auth.csrfToken;
    const conversationId = await dispatch(openConversation(peerId)).unwrap();
    if (!session || getState().auth.csrfToken !== session) throw new Error("Session changed.");
    return dispatch(sendMessage({
      conversationId, clientMessageId, storyId, type: "post", createdAt: new Date().toISOString(),
    })).unwrap();
  };

// The server treats the same id and text as one message, so a retry after a
// lost response cannot create a duplicate.
export const retryMessage = (conversationId: string, pending: PendingMessage) =>
  sendMessage({
    conversationId,
    text: pending.text,
    clientMessageId: pending.clientMessageId,
    createdAt: pending.createdAt,
  });

interface MarkReadArgs {
  conversationId: string;
  sequence: number;
  previous: number;
}

export const markRead = createAsyncThunk<void, MarkReadArgs, ThunkConfig>(
  "chat/markRead",
  async ({ conversationId, sequence }, { rejectWithValue, requestId, signal }) => {
    try {
      await markReadRequest(conversationId, sequence, chatSignal(requestId, signal));
    } catch (error) {
      return rejectWithValue(reject(error));
    }
  },
);

// Marks the peer's messages read up to `sequence`, the newest unread one on
// screen. Hidden tabs and positions already covered send nothing.
export const markVisibleRead =
  (conversationId: string, sequence: number) =>
  (dispatch: AppDispatch, getState: () => RootState) => {
    if (document.hidden) return;
    const thread = getState().chat.threads[conversationId];
    if (!thread || thread.unavailable || thread.readingThrough || sequence <= thread.readThrough) return;
    const target = thread.messages.find(message => message.sequence === sequence);
    if (!target || target.sender === getState().auth.user?._id || target.readAt) return;
    void dispatch(markRead({ conversationId, sequence, previous: thread.readThrough }));
  };

const threadOf = (state: ChatState, conversationId: string): ThreadState =>
  (state.threads[conversationId] ??= { ...emptyThread, messages: [], pending: [] });

const makeUnavailable = (state: ChatState, conversationId: string) => {
  state.threads[conversationId] = { ...emptyThread, unavailable: true, status: "succeeded" };
  state.inboxRequestId = null;
  state.inbox = state.inbox.filter((row) => row.id !== conversationId);
};

const mergeMessages = (
  state: ChatState,
  conversationId: string,
  incoming: ChatMessage[],
  viewerId: string | undefined,
) => {
  const thread = threadOf(state, conversationId);
  if (incoming.length) {
    const bySequence = new Map(thread.messages.map((message) => [message.sequence, message]));
    for (const message of incoming) bySequence.set(message.sequence, message);
    thread.messages = [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);

    const confirmed = new Set(
      incoming
        .filter((message) => message.sender === viewerId)
        .map((message) => message.clientMessageId),
    );
    thread.pending = thread.pending.filter((item) => !confirmed.has(item.clientMessageId));
  }
  thread.hasOlder = thread.messages.length > 0 && thread.messages[0].sequence > 1;

  const newest = thread.messages[thread.messages.length - 1];
  const row = state.inbox.find((item) => item.id === conversationId);
  if (row && newest && (!row.lastMessage || newest.sequence > row.lastMessage.sequence)) {
    row.lastMessage = {
      type: newest.type,
      sequence: newest.sequence,
      sender: newest.sender,
      text: newest.text,
      createdAt: newest.createdAt,
    };
  }
};

const sendErrorMessage = (error: AppError): string => {
  if (error.status === 429) return "You're sending messages too fast. Wait a moment, then retry.";
  if (error.status === undefined || error.status >= 500) return "Not sent. Check your connection and retry.";
  return error.message;
};

const chatSlice = createSlice({
  name: "chat",
  initialState,
  reducers: {
    resetChat: () => initialState,
    revokeThread: (state, action: PayloadAction<string>) => makeUnavailable(state, action.payload),
    reopenThread: (state, action: PayloadAction<string>) => {
      const thread = state.threads[action.payload];
      if (thread?.unavailable) delete state.threads[action.payload];
      else if (thread?.messages.some(message => message.type === "post")) {
        // Incremental polling cannot see edits or deletions of older cards.
        thread.messages = [];
        thread.syncedThrough = null;
        thread.status = "idle";
        thread.hasOlder = false;
      }
    },
    discardMessage: (
      state,
      action: PayloadAction<{ conversationId: string; clientMessageId: string }>,
    ) => {
      const thread = state.threads[action.payload.conversationId];
      if (!thread) return;
      thread.pending = thread.pending.filter(
        (item) => item.clientMessageId !== action.payload.clientMessageId || item.status !== "failed",
      );
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchInbox.pending, (state, action) => {
        state.inboxRequestId = action.meta.requestId;
        if (state.inboxStatus === "idle") state.inboxStatus = "loading";
      })
      .addCase(fetchInbox.fulfilled, (state, action) => {
        if (state.inboxRequestId !== action.meta.requestId) return;
        // A read receipt sent after this response left the server already
        // cleared these messages; keep the local count at zero.
        // A conversation that left the inbox lost its friendship. One opened
        // locally may simply be newer than this response, so it stays; its
        // own requests report a 404 if it was closed.
        const listed = new Set(action.payload.map(row => row.id));
        const kept = state.inbox.filter(row => row.local && !listed.has(row.id));
        for (const old of state.inbox) {
          if (!old.local && !listed.has(old.id)) makeUnavailable(state, old.id);
        }
        state.inbox = [
          ...action.payload.map((row) => {
            const readThrough = state.threads[row.id]?.readThrough ?? 0;
            return row.lastMessage && row.lastMessage.sequence <= readThrough
              ? { ...row, unreadCount: 0 }
              : row;
          }),
          ...kept,
        ];
        state.inboxStatus = "succeeded";
        state.inboxError = null;
      })
      .addCase(fetchInbox.rejected, (state, action) => {
        if (state.inboxRequestId !== action.meta.requestId) return;
        state.inboxStatus = "failed";
        state.inboxError = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(openConversation.fulfilled, (state, action) => {
        const id = action.payload;
        const thread = state.threads[id];
        if (thread?.unavailable) state.threads[id] = { ...emptyThread, messages: [], pending: [] };
        if (!state.inbox.some((row) => row.id === id)) {
          state.inbox.push({ id, peerId: action.meta.arg, lastMessage: null, unreadCount: 0, local: true });
        }
      })
      .addCase(syncThread.pending, (state, action) => {
        const thread = threadOf(state, action.meta.arg);
        if (thread.status === "idle" || thread.status === "failed") thread.status = "loading";
      })
      .addCase(syncThread.fulfilled, (state, action) => {
        const thread = threadOf(state, action.meta.arg);
        const { messages, viewerId } = action.payload;
        mergeMessages(state, action.meta.arg, messages, viewerId);
        const last = messages[messages.length - 1]?.sequence ?? 0;
        thread.syncedThrough = Math.max(thread.syncedThrough ?? 0, last);
        thread.status = "succeeded";
        thread.error = null;
      })
      .addCase(syncThread.rejected, (state, action) => {
        const error = action.payload ?? normalizeApiError(action.error);
        if (error.status === 404) {
          makeUnavailable(state, action.meta.arg);
          return;
        }
        const thread = threadOf(state, action.meta.arg);
        // After the first load, a failed poll keeps what is shown and retries.
        if (thread.syncedThrough === null) {
          thread.status = "failed";
          thread.error = error;
        }
      })
      .addCase(loadOlderMessages.pending, (state, action) => {
        const thread = threadOf(state, action.meta.arg);
        thread.loadingOlder = true;
        thread.olderError = null;
      })
      .addCase(loadOlderMessages.fulfilled, (state, action) => {
        mergeMessages(state, action.meta.arg, action.payload.messages, action.payload.viewerId);
        threadOf(state, action.meta.arg).loadingOlder = false;
      })
      .addCase(loadOlderMessages.rejected, (state, action) => {
        const error = action.payload ?? normalizeApiError(action.error);
        if (error.status === 404) {
          makeUnavailable(state, action.meta.arg);
          return;
        }
        const thread = threadOf(state, action.meta.arg);
        thread.loadingOlder = false;
        thread.olderError = error;
      })
      .addCase(sendMessage.pending, (state, action) => {
        // The share panel owns progress and retries for each recipient.
        if (action.meta.arg.type === "post") return;
        const { conversationId, clientMessageId, text, createdAt } = action.meta.arg;
        const thread = threadOf(state, conversationId);
        const existing = thread.pending.find((item) => item.clientMessageId === clientMessageId);
        if (existing) {
          existing.status = "sending";
          existing.error = null;
        } else {
          thread.pending.push({ clientMessageId, text, createdAt, status: "sending", error: null });
        }
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        const { conversationId } = action.meta.arg;
        mergeMessages(state, conversationId, [action.payload], action.payload.sender);
      })
      .addCase(sendMessage.rejected, (state, action) => {
        const { conversationId, clientMessageId } = action.meta.arg;
        const error = action.payload ?? normalizeApiError(action.error);
        const thread = threadOf(state, conversationId);
        const item = thread.pending.find((entry) => entry.clientMessageId === clientMessageId);
        if (item) {
          item.status = "failed";
          item.error = error.status === 404 ? "Not sent." : sendErrorMessage(error);
        }
        if (error.status === 404) makeUnavailable(state, conversationId);
      })
      .addCase(markRead.pending, (state, action) => {
        const { conversationId, sequence } = action.meta.arg;
        const thread = threadOf(state, conversationId);
        thread.readingThrough = Math.max(thread.readingThrough, sequence);
      })
      .addCase(markRead.fulfilled, (state, action) => {
        const { conversationId, sequence } = action.meta.arg;
        const thread = threadOf(state, conversationId);
        thread.readThrough = Math.max(thread.readThrough, sequence);
        if (thread.readingThrough <= sequence) thread.readingThrough = 0;
        const row = state.inbox.find(item => item.id === conversationId);
        const last = row?.lastMessage;
        if (!row || !last) return;
        if (last.sequence <= sequence) row.unreadCount = 0;
        else if ((thread.syncedThrough ?? 0) >= last.sequence) {
          row.unreadCount = thread.messages.filter(message => message.sequence > sequence &&
            message.sequence <= last.sequence && message.sender === row.peerId && !message.readAt).length;
        }
      })
      .addCase(markRead.rejected, (state, action) => {
        const { conversationId, sequence } = action.meta.arg;
        const error = action.payload ?? normalizeApiError(action.error);
        if (error.status === 404) {
          makeUnavailable(state, conversationId);
          return;
        }
        // Let the next poll try again.
        const thread = threadOf(state, conversationId);
        if (thread.readingThrough === sequence) thread.readingThrough = 0;
      })
      .addCase(signOut.fulfilled, () => initialState)
      .addCase(sessionExpired, () => initialState);
  },
});

export const { discardMessage, reopenThread, resetChat, revokeThread } = chatSlice.actions;
export const chatReducer = chatSlice.reducer;

export const selectUnreadTotal = (state: RootState): number =>
  state.chat.inbox.reduce((total, row) => total + row.unreadCount, 0);

export const selectThread = (state: RootState, conversationId: string): ThreadState =>
  state.chat.threads[conversationId] ?? emptyThread;

// Conversation ids are the two participants' ids, sorted and joined by ":".
export const peerIdOf = (conversationId: string, viewerId: string | undefined): string | null => {
  const ids = conversationId.split(":");
  if (ids.length !== 2 || !viewerId || !ids.includes(viewerId)) return null;
  const peer = ids.find((id) => id !== viewerId);
  return peer && /^[a-f0-9]{24}$/.test(peer) ? peer : null;
};

export const conversationPath = (conversationId: string) =>
  `/messages/${encodeURIComponent(conversationId)}`;
