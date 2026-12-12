export interface LastMessage {
  sequence: number;
  sender: string;
  text: string;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  peerId: string;
  // null until someone sends the first message.
  lastMessage: LastMessage | null;
  unreadCount: number;
}

export interface ChatMessage {
  _id: string;
  conversation: string;
  sender: string;
  sequence: number;
  clientMessageId: string;
  text: string;
  createdAt: string;
  readAt: string | null;
}

export interface PendingMessage {
  clientMessageId: string;
  text: string;
  createdAt: string;
  status: "sending" | "failed";
  error: string | null;
}

export interface MessagePage {
  after?: number;
  before?: number;
}
