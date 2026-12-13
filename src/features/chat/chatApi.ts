import { apiClient } from "../../api/client";
import type {
  ChatMessage,
  ConversationSummary,
  MessagePage,
  SendBody,
} from "./chat.types";

// Conversation ids join two user ids with ":", so they are always encoded.
const conversationPath = (id: string) =>
  `/conversations/${encodeURIComponent(id)}`;

export const fetchInboxRequest = async (signal?: AbortSignal): Promise<ConversationSummary[]> => {
  const { data } = await apiClient.get<ConversationSummary[]>("/conversations", { signal });
  return data;
};

export const openConversationRequest = async (peerId: string, signal?: AbortSignal): Promise<string> => {
  const { data } = await apiClient.post<{ id: string }>("/conversations", { peerId }, { signal, timeout: SEND_TIMEOUT_MS });
  return data.id;
};

// Without a limit a stalled send would show "Sending…" forever. A timed-out
// send becomes a failed message, and its retry reuses the same client id.
export const SEND_TIMEOUT_MS = 15_000;

// Pages hold up to MESSAGE_PAGE_SIZE messages in ascending sequence order.
export const MESSAGE_PAGE_SIZE = 30;

export const fetchMessagesRequest = async (
  id: string,
  page: MessagePage = {},
  signal?: AbortSignal,
): Promise<ChatMessage[]> => {
  const { data } = await apiClient.get<ChatMessage[]>(
    `${conversationPath(id)}/messages`,
    { params: page, signal },
  );
  return data;
};

export const sendMessageRequest = async (
  id: string,
  body: SendBody,
  signal?: AbortSignal,
): Promise<ChatMessage> => {
  const { data } = await apiClient.post<ChatMessage>(
    `${conversationPath(id)}/messages`,
    body,
    { signal, timeout: SEND_TIMEOUT_MS },
  );
  return data;
};

export const markReadRequest = async (id: string, sequence: number, signal?: AbortSignal): Promise<void> => {
  await apiClient.post(`${conversationPath(id)}/read`, { sequence }, { signal });
};
