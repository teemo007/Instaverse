import type { ChatMessage, ConversationSummary } from "./chat.types";

// Test fixtures. Conversation ids need real-looking user ids.
export const ME = "a".repeat(24);
export const PEER = "b".repeat(24);
export const CONVERSATION = `${ME}:${PEER}`;

export const chatMessage = (
  sequence: number,
  overrides: Partial<ChatMessage> = {},
): ChatMessage => ({
  _id: `m${sequence}`,
  conversation: CONVERSATION,
  sender: PEER,
  sequence,
  clientMessageId: `c${sequence}`,
  text: `message ${sequence}`,
  createdAt: new Date(Date.UTC(2026, 11, 12, 10, sequence)).toISOString(),
  readAt: null,
  ...overrides,
});

export const summary = (overrides: Partial<ConversationSummary> = {}): ConversationSummary => ({
  id: CONVERSATION,
  peerId: PEER,
  lastMessage: null,
  unreadCount: 0,
  ...overrides,
});
