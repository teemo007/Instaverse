import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

import type { AppError, AsyncStatus } from "../../api/api.types";
import { normalizeApiError } from "../../api/errors";
import type { RootState } from "../../app/store";
import { addComment, fetchComments } from "../comments/commentsSlice";
import { userUpdated } from "../auth/authSlice";
import {
  createStoryRequest,
  deleteStoryRequest,
  fetchStoriesRequest,
  fetchStoryRequest,
  likeStoryRequest,
  updateStoryRequest,
} from "./storiesApi";
import type { Story, StoryInput, StoryPage, StoryQuery } from "./story.types";

// The post opened from a link (/p/:id). It is kept apart from the feed so a
// post that was never in the feed can still be liked, edited and deleted.
export interface CurrentStoryState {
  id: string | null;
  item: Story | null;
  status: AsyncStatus;
  error: AppError | null;
}

export interface StoriesState {
  items: Story[];
  userId?: string;
  nextCursor?: string | null;
  total?: number;
  requestId?: string;
  status: AsyncStatus;
  error: AppError | null;
  current: CurrentStoryState;
}

interface UpdateStoryArgs {
  storyId: string;
  story: StoryInput;
}

export const initialCurrentStory: CurrentStoryState = {
  id: null,
  item: null,
  status: "idle",
  error: null,
};

const initialState: StoriesState = {
  items: [],
  status: "idle",
  error: null,
  current: initialCurrentStory,
};

// A like or edit replaces the story wherever it is shown.
const replaceStory = (state: StoriesState, story: Story): void => {
  const index = state.items.findIndex((item) => item._id === story._id);
  if (index !== -1) state.items[index] = story;
  if (state.current.item?._id === story._id) state.current.item = story;
};

const updateCommentCount = (state: StoriesState, id: string, count?: number): void => {
  const feedItem = state.items.find(item => item._id === id);
  for (const item of [feedItem, state.current.item]) {
    if (item?._id === id) item.commentCount = count ?? item.commentCount + 1;
  }
};

export const fetchStories = createAsyncThunk<
  StoryPage,
  StoryQuery | void,
  { rejectValue: AppError }
>("stories/fetchStories", async (query, { rejectWithValue }) => {
  try {
    return await fetchStoriesRequest(query || {});
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

// Loads one post without touching the feed's status. The page aborts the
// request when it leaves, so only the latest id's answer is stored.
export const fetchStory = createAsyncThunk<
  Story,
  string,
  { rejectValue: AppError }
>("stories/fetchStory", async (storyId, { rejectWithValue, signal }) => {
  try {
    return await fetchStoryRequest(storyId, signal);
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

export const createStory = createAsyncThunk<
  Story,
  StoryInput,
  { rejectValue: AppError }
>("stories/createStory", async (story, { rejectWithValue }) => {
  try {
    return await createStoryRequest(story);
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

export const updateStory = createAsyncThunk<
  Story,
  UpdateStoryArgs,
  { rejectValue: AppError }
>("stories/updateStory", async ({ storyId, story }, { rejectWithValue }) => {
  try {
    return await updateStoryRequest(storyId, story);
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

export const deleteStory = createAsyncThunk<
  string,
  string,
  { rejectValue: AppError }
>("stories/deleteStory", async (storyId, { rejectWithValue }) => {
  try {
    await deleteStoryRequest(storyId);
    return storyId;
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

export const likeStory = createAsyncThunk<
  Story,
  string,
  { rejectValue: AppError }
>("stories/likeStory", async (storyId, { rejectWithValue }) => {
  try {
    return await likeStoryRequest(storyId);
  } catch (error) {
    return rejectWithValue(normalizeApiError(error));
  }
});

const storiesSlice = createSlice({
  name: "stories",
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchStories.pending, (state, action) => {
        const userId = action.meta.arg?.userId;
        if (state.userId !== userId) {
          state.items = [];
          state.total = undefined;
          state.nextCursor = null;
        }
        state.userId = userId;
        state.requestId = action.meta.requestId;
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchStories.fulfilled, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = undefined;
        const { items, nextCursor, total } = action.payload;
        if (action.meta.arg?.before) {
          const loaded = new Set(state.items.map(item => item._id));
          state.items.push(...items.filter(item => !loaded.has(item._id)));
        } else {
          state.items = items;
        }
        state.nextCursor = nextCursor;
        state.total = total;
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(fetchStories.rejected, (state, action) => {
        if (state.requestId !== action.meta.requestId) return;
        state.requestId = undefined;
        state.status = "failed";
        state.error = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(fetchStory.pending, (state, action) => {
        const id = action.meta.arg;
        state.current = {
          id,
          item: state.current.item?._id === id ? state.current.item : null,
          status: "loading",
          error: null,
        };
      })
      .addCase(fetchStory.fulfilled, (state, action) => {
        if (state.current.id !== action.meta.arg) return;
        state.current.item = action.payload;
        state.current.status = "succeeded";
        replaceStory(state, action.payload);
      })
      .addCase(fetchStory.rejected, (state, action) => {
        if (action.meta.aborted || state.current.id !== action.meta.arg) return;
        state.current.item = null;
        state.current.status = "failed";
        state.current.error = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(fetchComments.fulfilled, (state, action) => {
        const count = action.payload.filter(comment => comment.parentId === null).length;
        updateCommentCount(state, action.meta.arg, count);
      })
      .addCase(addComment.fulfilled, (state, action) => {
        updateCommentCount(state, action.meta.arg.storyId);
      })
      .addCase(createStory.fulfilled, (state, action) => {
        if (state.userId && state.userId !== action.payload.userId) return;
        state.items.unshift(action.payload);
        if (state.total !== undefined) state.total++;
      })
      .addCase(updateStory.fulfilled, (state, action) => {
        replaceStory(state, action.payload);
      })
      .addCase(deleteStory.fulfilled, (state, action) => {
        const index = state.items.findIndex(item => item._id === action.payload);
        if (index !== -1) {
          state.items.splice(index, 1);
          if (state.total !== undefined) state.total--;
        }
        if (state.current.item?._id === action.payload) state.current.item = null;
      })
      .addCase(likeStory.fulfilled, (state, action) => {
        replaceStory(state, action.payload);
      })
      // The feed shows the author's live avatar, so a new one shows on old posts.
      .addCase(userUpdated, (state, action) => {
        const { _id, avatar } = action.payload;
        for (const story of state.items) {
          if (story.userId === _id) story.avatar = avatar;
        }
        if (state.current.item?.userId === _id) state.current.item.avatar = avatar;
      });
  },
});

export const storiesReducer = storiesSlice.reducer;

export const selectStoryById = (
  state: RootState,
  storyId: string,
): Story | undefined =>
  state.stories.items.find((story) => story._id === storyId) ??
  (state.stories.current.item?._id === storyId
    ? state.stories.current.item
    : undefined);
