export interface PostPreview {
  username: string;
  avatar?: string;
  image: string;
  imageFileId?: string;
  caption: string;
}

export type SendBody =
  | { clientMessageId: string; text: string; type?: "text" }
  | { clientMessageId: string; type: "post"; storyId: string };

export interface LastMessage {
  type?: "text" | "post";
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
  type?: "text" | "post";
  storyId?: string;
  post?: PostPreview | null;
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
