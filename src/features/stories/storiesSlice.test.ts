import { describe, expect, it } from "vitest";

import type { RootState } from "../../app/store";
import { userUpdated } from "../auth/authSlice";
import {
  createStory,
  deleteStory,
  fetchStories,
  fetchStory,
  initialCurrentStory,
  likeStory,
  selectStoryById,
  storiesReducer,
  updateStory,
  type StoriesState,
} from "./storiesSlice";
import type { Story, StoryInput } from "./story.types";

const firstStory: Story = {
  _id: "story-1",
  caption: "First story",
  username: "kyle",
  userId: "user-1",
  image: "data:image/png;base64,first",
  tags: "first",
  likes: [],
  postDate: "2026-10-15T12:00:00.000Z",
  comments: [],
};

const secondStory: Story = {
  _id: "story-2",
  caption: "Second story",
  username: "sora",
  userId: "user-2",
  image: "data:image/png;base64,second",
  likes: ["user-1"],
  postDate: "2026-10-15T13:00:00.000Z",
  comments: ["comment-1"],
};

const storyInput: StoryInput = {
  caption: firstStory.caption,
  image: firstStory.image,
  tags: firstStory.tags,
};

const stateWithStories = (...items: Story[]): StoriesState => ({
  items,
  status: "idle",
  error: null,
  current: initialCurrentStory,
});

const withCurrent = (state: StoriesState, item: Story): StoriesState => ({
  ...state,
  current: { id: item._id, item, status: "succeeded", error: null },
});

describe("storiesSlice", () => {
  it("sets loading and clears a stale error when fetch starts", () => {
    const state: StoriesState = {
      items: [firstStory],
      status: "failed",
      error: { message: "Old failure", status: 500 },
      current: initialCurrentStory,
    };

    expect(storiesReducer(state, fetchStories.pending("request-1"))).toEqual({
      items: [firstStory],
      status: "loading",
      error: null,
      current: initialCurrentStory,
    });
  });

  it("replaces the collection when fetch succeeds", () => {
    expect(
      storiesReducer(
        stateWithStories(firstStory),
        fetchStories.fulfilled([secondStory], "request-1"),
      ),
    ).toEqual({
      items: [secondStory],
      status: "succeeded",
      error: null,
      current: initialCurrentStory,
    });
  });

  it("puts a newly created story at the top of the feed", () => {
    const nextState = storiesReducer(
      stateWithStories(firstStory),
      createStory.fulfilled(secondStory, "request-1", storyInput),
    );

    expect(nextState.items).toEqual([secondStory, firstStory]);
  });

  it("replaces an updated story by id", () => {
    const updatedStory = { ...firstStory, caption: "Updated caption" };
    const nextState = storiesReducer(
      stateWithStories(firstStory, secondStory),
      updateStory.fulfilled(updatedStory, "request-1", {
        storyId: firstStory._id,
        story: storyInput,
      }),
    );

    expect(nextState.items).toEqual([updatedStory, secondStory]);
  });

  it("replaces a liked story by id", () => {
    const likedStory = { ...firstStory, likes: ["user-1"] };
    const nextState = storiesReducer(
      stateWithStories(firstStory, secondStory),
      likeStory.fulfilled(likedStory, "request-1", firstStory._id),
    );

    expect(nextState.items).toEqual([likedStory, secondStory]);
  });

  it("removes a deleted story by id", () => {
    const nextState = storiesReducer(
      stateWithStories(firstStory, secondStory),
      deleteStory.fulfilled(firstStory._id, "request-1", firstStory._id),
    );

    expect(nextState.items).toEqual([secondStory]);
  });

  it("stores the normalized error when fetch fails", () => {
    const error = { message: "Unable to load stories", status: 503 };
    const nextState = storiesReducer(
      undefined,
      fetchStories.rejected(
        new Error("Rejected"),
        "request-1",
        undefined,
        error,
      ),
    );

    expect(nextState.status).toBe("failed");
    expect(nextState.error).toEqual(error);
  });
});

describe("a post opened from a link", () => {
  it("loads into the current post without touching the feed status", () => {
    let state = storiesReducer(stateWithStories(), fetchStory.pending("request-1", secondStory._id));
    expect(state.current).toEqual({ id: secondStory._id, item: null, status: "loading", error: null });

    state = storiesReducer(state, fetchStory.fulfilled(secondStory, "request-1", secondStory._id));
    expect(state.current).toEqual({ id: secondStory._id, item: secondStory, status: "succeeded", error: null });
    expect(state.items).toEqual([]);
    expect(state.status).toBe("idle");
  });

  it("refreshes the feed's copy of the loaded post", () => {
    const fresh = { ...firstStory, likes: ["user-2"] };
    const state = storiesReducer(
      storiesReducer(stateWithStories(firstStory, secondStory), fetchStory.pending("request-1", firstStory._id)),
      fetchStory.fulfilled(fresh, "request-1", firstStory._id),
    );

    expect(state.items).toEqual([fresh, secondStory]);
  });

  it("ignores an answer for a post the page already left", () => {
    let state = storiesReducer(stateWithStories(), fetchStory.pending("request-1", firstStory._id));
    state = storiesReducer(state, fetchStory.pending("request-2", secondStory._id));
    state = storiesReducer(state, fetchStory.fulfilled(firstStory, "request-1", firstStory._id));
    state = storiesReducer(
      state,
      fetchStory.rejected(new Error("Rejected"), "request-1", firstStory._id, { message: "Gone", status: 404 }),
    );

    expect(state.current).toEqual({ id: secondStory._id, item: null, status: "loading", error: null });
  });

  it("ignores an aborted request and stores other failures", () => {
    const pending = storiesReducer(stateWithStories(), fetchStory.pending("request-1", firstStory._id));
    const aborted = fetchStory.rejected(
      Object.assign(new Error("Aborted"), { name: "AbortError" }), "request-1", firstStory._id,
    );
    expect(aborted.meta.aborted).toBe(true);
    expect(storiesReducer(pending, aborted)).toEqual(pending);

    const error = { message: "Story not found.", status: 404 };
    const failed = storiesReducer(
      pending,
      fetchStory.rejected(new Error("Rejected"), "request-1", firstStory._id, error),
    );
    expect(failed.current).toEqual({ id: firstStory._id, item: null, status: "failed", error });
  });

  it("applies likes, edits, avatars and deletion to the current post", () => {
    let state = withCurrent(stateWithStories(), secondStory);
    const liked = { ...secondStory, likes: [] };
    state = storiesReducer(state, likeStory.fulfilled(liked, "request-1", secondStory._id));
    expect(state.current.item).toEqual(liked);

    const edited = { ...liked, caption: "Edited" };
    state = storiesReducer(
      state,
      updateStory.fulfilled(edited, "request-2", { storyId: secondStory._id, story: storyInput }),
    );
    expect(state.current.item).toEqual(edited);

    state = storiesReducer(
      state,
      userUpdated({ _id: "user-2", username: "sora", email: "sora@example.com", avatar: "https://example.com/a.jpg" }),
    );
    expect(state.current.item?.avatar).toBe("https://example.com/a.jpg");

    state = storiesReducer(state, deleteStory.fulfilled(secondStory._id, "request-3", secondStory._id));
    expect(state.current.item).toBeNull();
  });

  it("finds a post in the feed or the current post", () => {
    const root = (stories: StoriesState) => ({ stories }) as RootState;
    const state = withCurrent(stateWithStories(firstStory), secondStory);

    expect(selectStoryById(root(state), firstStory._id)).toEqual(firstStory);
    expect(selectStoryById(root(state), secondStory._id)).toEqual(secondStory);
    expect(selectStoryById(root(state), "story-3")).toBeUndefined();
  });
});
