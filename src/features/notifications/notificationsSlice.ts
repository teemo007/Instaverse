import { createAsyncThunk, createSlice, isAnyOf } from "@reduxjs/toolkit";
import { apiClient } from "../../api/client";
import { linkGoogle, sessionExpired, signIn, signInWithGoogle, signOut, signUp } from "../auth/authSlice";

export interface Activity {
  id: string;
  kind: "like" | "comment" | "reply" | "accepted";
  actor: { _id: string; username: string; avatar?: string } | null;
  count: number;
  storyId?: string;
  commentId?: string;
  occurredAt: string;
  unread: boolean;
}

interface Count { unreadCount: number }
interface Page extends Count { items: Activity[]; nextCursor: string | null }
interface State extends Page {
  pageRequest: string | null;
  badgeRequest: string | null;
  readRequest: string | null;
  failed: boolean;
  failedCursor?: string;
  needsRefresh: boolean;
}

const initialState: State = {
  items: [], nextCursor: null, unreadCount: 0,
  pageRequest: null, badgeRequest: null, readRequest: null, failed: false, needsRefresh: false,
};

export const fetchUnread = createAsyncThunk("notifications/unread", async (_, { signal }) =>
  (await apiClient.get<Count>("/notifications/unread", { signal })).data,
);

export const fetchNotifications = createAsyncThunk(
  "notifications/page",
  async (before: string | undefined, { signal }) =>
    (await apiClient.get<Page>("/notifications", { params: { before }, signal })).data,
);

export const markRead = createAsyncThunk("notifications/read", async (id: string | undefined) => {
  const path = id ? `/notifications/${encodeURIComponent(id)}/read` : "/notifications/read-all";
  return (await apiClient.post<Count>(path, {})).data;
});

const slice = createSlice({
  name: "notifications",
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(fetchUnread.pending, (state, { meta }) => {
        state.badgeRequest = meta.requestId;
      })
      .addCase(fetchUnread.fulfilled, (state, { meta, payload }) => {
        if (state.badgeRequest !== meta.requestId || state.readRequest) return;
        if (state.unreadCount !== payload.unreadCount) state.needsRefresh = true;
        state.unreadCount = payload.unreadCount;
        state.badgeRequest = null;
      })
      .addCase(fetchNotifications.pending, (state, { meta }) => {
        state.pageRequest = meta.requestId;
        state.failed = false;
      })
      .addCase(fetchNotifications.fulfilled, (state, { meta, payload }) => {
        if (state.pageRequest !== meta.requestId) return;
        state.pageRequest = null;
        state.badgeRequest = null;
        state.unreadCount = payload.unreadCount;
        state.nextCursor = payload.nextCursor;
        if (!meta.arg) {
          state.items = payload.items;
          state.needsRefresh = false;
        } else {
          const seen = new Set(state.items.map(item => item.id));
          state.items.push(...payload.items.filter(item => !seen.has(item.id)));
        }
      })
      .addCase(fetchNotifications.rejected, (state, { meta }) => {
        if (state.pageRequest !== meta.requestId) return;
        state.pageRequest = null;
        state.failed = !meta.aborted;
        state.failedCursor = meta.arg;
      })
      .addCase(markRead.pending, (state, { meta }) => {
        state.readRequest = meta.requestId;
        state.pageRequest = null;
      })
      .addCase(markRead.fulfilled, (state, { meta, payload }) => {
        if (state.readRequest !== meta.requestId) return;
        state.readRequest = null;
        // A poll started before the write may resolve after it.
        state.badgeRequest = null;
        state.unreadCount = payload.unreadCount;
        for (const item of state.items) {
          if (!meta.arg || item.id === meta.arg) item.unread = false;
        }
      })
      .addCase(markRead.rejected, (state, { meta }) => {
        if (state.readRequest === meta.requestId) state.readRequest = null;
      })
      .addCase(signOut.rejected, (state, action) =>
        action.payload?.status === 401 ? initialState : state)
      .addMatcher(isAnyOf(
        sessionExpired, signOut.fulfilled, signIn.fulfilled, signInWithGoogle.fulfilled,
        linkGoogle.fulfilled, signUp.fulfilled,
      ), () => initialState);
  },
});

export const notificationsReducer = slice.reducer;
