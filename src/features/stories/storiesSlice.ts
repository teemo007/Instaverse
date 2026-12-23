import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

import type { AppError, AsyncStatus } from "../../api/api.types";
import { normalizeApiError } from "../../api/errors";
import type { RootState } from "../../app/store";
import { userUpdated } from "../auth/authSlice";
import {
  createStoryRequest,
  deleteStoryRequest,
  fetchStoriesRequest,
  fetchStoryRequest,
  likeStoryRequest,
  updateStoryRequest,
} from "./storiesApi";
import type { Story, StoryInput } from "./story.types";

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

export const fetchStories = createAsyncThunk<
  Story[],
  void,
  { rejectValue: AppError }
>("stories/fetchStories", async (_, { rejectWithValue }) => {
  try {
    return await fetchStoriesRequest();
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
      .addCase(fetchStories.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchStories.fulfilled, (state, action) => {
        state.items = action.payload;
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(fetchStories.rejected, (state, action) => {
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
      .addCase(createStory.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(createStory.fulfilled, (state, action) => {
        state.items.unshift(action.payload);
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(createStory.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(updateStory.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(updateStory.fulfilled, (state, action) => {
        replaceStory(state, action.payload);
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(updateStory.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(deleteStory.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(deleteStory.fulfilled, (state, action) => {
        state.items = state.items.filter(
          (story) => story._id !== action.payload,
        );
        if (state.current.item?._id === action.payload) {
          state.current.item = null;
        }
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(deleteStory.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload ?? normalizeApiError(action.error);
      })
      .addCase(likeStory.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(likeStory.fulfilled, (state, action) => {
        replaceStory(state, action.payload);
        state.status = "succeeded";
        state.error = null;
      })
      .addCase(likeStory.rejected, (state, action) => {
        state.status = "failed";
        state.error = action.payload ?? normalizeApiError(action.error);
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
