// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { chatReducer, emptyThread, fetchInbox, markRead, sendMessage, syncThread } from "./chatSlice";
import type { ChatMessage } from "./chat.types";

const id = "111111111111111111111111:222222222222222222222222";
const me = id.split(":")[0];
const peer = id.split(":")[1];
const row = (sequence: number): ChatMessage => ({
  _id: String(sequence), conversation: id, sequence, text: "private", clientMessageId: String(sequence),
  sender: peer, createdAt: "2026-01-01", readAt: null,
});

describe("private chat state", () => {
  it("erases confirmed and optimistic text when access is revoked", () => {
    let state = chatReducer(undefined, syncThread.fulfilled({ messages: [row(1)], viewerId: me }, "sync", id));
    state = chatReducer(state, sendMessage.pending("pending", {
      conversationId: id, clientMessageId: "outgoing", text: "private draft", createdAt: "today",
    }));
    state = chatReducer(state, syncThread.rejected(null, "sync", id, { message: "closed", status: 404 }));
    expect(state.threads[id]).toMatchObject({ messages: [], pending: [], unavailable: true });
    expect(JSON.stringify(state)).not.toContain("private");
  });

  it("keeps unread counts for messages above a confirmed read boundary", () => {
    let state = chatReducer(undefined, fetchInbox.pending("inbox", undefined));
    state = chatReducer(state, fetchInbox.fulfilled([{ id, peerId: peer, lastMessage: row(3), unreadCount: 3 }], "inbox", undefined));
    state = chatReducer(state, syncThread.fulfilled({ messages: [row(1), row(2), row(3)], viewerId: me }, "load", id));
    const args = { conversationId: id, sequence: 2, previous: emptyThread.readThrough };
    state = chatReducer(state, markRead.pending("receipt", args));
    state = chatReducer(state, markRead.fulfilled(undefined, "receipt", args));
    expect(state.inbox[0].unreadCount).toBe(1);
  });
});
