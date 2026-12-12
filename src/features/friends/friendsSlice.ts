import { createAsyncThunk, createSlice, isAnyOf } from "@reduxjs/toolkit";

import type { AppError, AsyncStatus } from "../../api/api.types";
import { normalizeApiError } from "../../api/errors";
import type { RootState } from "../../app/store";
import { linkGoogle, restoreSession, sessionExpired, signIn, signInWithGoogle, signOut, signUp } from "../auth/authSlice";
import {
  fetchFriendRequestsRequest,
  fetchFriendsRequest,
  friendActionRequest,
} from "./friendsApi";
import type {
  FriendAction,
  PublicUser,
  Relationship,
} from "./friends.types";

export interface FriendsState {
  friends: PublicUser[];
  incoming: PublicUser[];
  outgoing: PublicUser[];
  status: AsyncStatus;
  error: AppError | null;
  // Polling and post-action refreshes can overlap; only the newest applies.
  latestRequestId: string | null;
}

interface FriendLists {
  friends: PublicUser[];
  incoming: PublicUser[];
  outgoing: PublicUser[];
}

export interface FriendActionArgs {
  action: FriendAction;
  peerId: string;
}

const initialState: FriendsState = {
  friends: [],
  incoming: [],
  outgoing: [],
  status: "idle",
  error: null,
  latestRequestId: null,
};

export const fetchFriendships = createAsyncThunk<
  FriendLists,
  void,
  { rejectValue: AppError }
>("friends/fetchFriendships", async (_, { rejectWithValue, signal }) => {
  try {
    const [friends, requests] = await Promise.all([
      fetchFriendsRequest(signal),
      fetchFriendRequestsRequest(signal),
    ]);
    return { friends, ...requests };
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

// The server owns the state machine, so every action ends by re-reading the
// lists instead of guessing the result locally. A 409 means the request
// changed elsewhere, and the refresh shows its current state.
export const performFriendAction = createAsyncThunk<
  Relationship | null,
  FriendActionArgs,
  { rejectValue: AppError; state: RootState }
>("friends/performFriendAction", async ({ action, peerId }, { dispatch, getState, rejectWithValue }) => {
  const session = getState().auth.csrfToken;
  try {
    return await friendActionRequest(action, peerId);
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  } finally {
    if (session && getState().auth.csrfToken === session) void dispatch(fetchFriendships());
  }
});

const friendsSlice = createSlice({
  name: "friends",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchFriendships.pending, (state, action) => {
        state.latestRequestId = action.meta.requestId;
        if (state.status === "idle") state.status = "loading";
      })
      .addCase(fetchFriendships.fulfilled, (state, action) => {
        if (state.latestRequestId !== action.meta.requestId) return;
        state.friends = action.payload.friends;
        state.incoming = action.payload.incoming;
        state.outgoing = action.payload.outgoing;
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(fetchFriendships.rejected, (state, action) => {
        if (state.latestRequestId !== action.meta.requestId) return;
        state.status = "failed";
        state.error = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(signOut.fulfilled, () => initialState)
      .addCase(sessionExpired, () => initialState)
      .addMatcher(isAnyOf(restoreSession.fulfilled, signIn.fulfilled, signUp.fulfilled,
        signInWithGoogle.fulfilled, linkGoogle.fulfilled), () => initialState);
  },
});

export const friendsReducer = friendsSlice.reducer;

const hasUser = (users: PublicUser[], id: string) =>
  users.some((user) => user.id === id);

// Derived from the friend and request lists. These lists cannot show the
// viewer's own blocks; the profile endpoint reports those.
export const selectRelationship = (
  state: RootState,
  userId: string,
): Relationship => {
  if (state.auth.user?._id === userId) return "self";
  const { friends, incoming, outgoing } = state.friends;
  if (hasUser(friends, userId)) return "friends";
  if (hasUser(incoming, userId)) return "incoming";
  if (hasUser(outgoing, userId)) return "outgoing";
  return "none";
};

export const selectIncomingCount = (state: RootState) =>
  state.friends.incoming.length;
