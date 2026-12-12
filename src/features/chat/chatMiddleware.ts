import { isAnyOf, isAsyncThunkAction, type Middleware } from "@reduxjs/toolkit";
import type { AuthState } from "../auth/authSlice";
import { performFriendAction } from "../friends/friendsSlice";
import { finishChatRequest, startChatRequest } from "./chatRequests";
import {
  fetchInbox, loadOlderMessages, markRead, openConversation, resetChat, revokeThread,
  sendMessage, syncThread, type ChatState,
} from "./chatSlice";

const chatRequest = isAsyncThunkAction(fetchInbox, openConversation, syncThread, loadOlderMessages, sendMessage, markRead);
const denied = isAnyOf(openConversation.rejected, syncThread.rejected, loadOlderMessages.rejected, sendMessage.rejected, markRead.rejected);
const pair = (first: string, second: string) => [first, second].sort().join(":");

export const chatMiddleware: Middleware<object, { auth: AuthState; chat: ChatState }> = api => {
  // A null target represents the inbox, whose summaries may include any thread.
  const active = new Map<string, string | null>();
  const cancel = (conversationId?: string) => {
    for (const [id, target] of active) {
      if (conversationId === undefined || target === null || target === conversationId) {
        active.delete(id);
        finishChatRequest(id, true);
      }
    }
  };
  const handle = (action: unknown, next: (action: unknown) => unknown) => {
    const { auth, chat } = api.getState();
    const viewer = auth.user?._id;
    if (viewer && performFriendAction.fulfilled.match(action) &&
        ["remove", "block"].includes(action.meta.arg.action)) {
      const id = pair(viewer, action.meta.arg.peerId);
      cancel(id);
      api.dispatch(revokeThread(id));
    }
    if (!chatRequest(action)) return next(action);
    const { requestId, requestStatus, arg } = action.meta;
    if (requestStatus === "pending") {
      const target = openConversation.pending.match(action) && viewer ? pair(viewer, action.meta.arg) :
        typeof arg === "string" ? arg : arg?.conversationId ?? null;
      active.set(requestId, target);
      startChatRequest(requestId);
    } else {
      // A cancelled transport can already have a response queued. Ignore it as well.
      if (!active.has(requestId)) return action;
      const target = active.get(requestId);
      active.delete(requestId);
      finishChatRequest(requestId);
      if (target && denied(action) && action.payload?.status === 404) {
        cancel(target);
        if (openConversation.rejected.match(action)) api.dispatch(revokeThread(target));
      }
      if (fetchInbox.fulfilled.match(action) && chat.inboxRequestId === requestId) {
        const listed = new Set(action.payload.map(row => row.id));
        for (const row of chat.inbox) if (!row.local && !listed.has(row.id)) cancel(row.id);
      }
    }
    return next(action);
  };

  return next => action => {
    const before = api.getState().auth.user?._id;
    const result = handle(action, next);
    // Signing out, expiring or switching accounts drops every chat request
    // and every message kept for the previous account.
    if (api.getState().auth.user?._id !== before) {
      cancel();
      api.dispatch(resetChat());
    }
    return result;
  };
};
