import { describe, expect, it } from "vitest";

import type { RootState } from "../../app/store";
import { addComment, fetchComments } from "../comments/commentsSlice";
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
  commentCount: 0,
};

const secondStory: Story = {
  _id: "story-2",
  caption: "Second story",
  username: "sora",
  userId: "user-2",
  image: "data:image/png;base64,second",
  likes: ["user-1"],
  postDate: "2026-10-15T13:00:00.000Z",
  commentCount: 1,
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
      requestId: "request-1",
      items: [firstStory],
      status: "loading",
      error: null,
      current: initialCurrentStory,
    });
  });

  it("replaces the collection when fetch succeeds", () => {
    expect(
      storiesReducer(
        storiesReducer(stateWithStories(firstStory), fetchStories.pending("request-1")),
        fetchStories.fulfilled({ items: [secondStory], nextCursor: null }, "request-1", undefined),
      ),
    ).toEqual({
      items: [secondStory],
      nextCursor: null,
      status: "succeeded",
      error: null,
      current: initialCurrentStory,
    });
  });

  it("syncs top-level counts on both copies until a fresh page arrives", () => {
    const storyId = firstStory._id;
    const comment = {
      _id: "root", story_id: storyId, user_id: null, content: "Hi",
      parentId: null, replies: [], createdAt: firstStory.postDate,
    };
    const state = withCurrent(stateWithStories(firstStory), firstStory);
    const read = storiesReducer(state, fetchComments.fulfilled(
      [comment, { ...comment, _id: "reply", parentId: comment._id }], "read", storyId,
    ));
    expect(read.items[0].commentCount).toBe(1);
    const added = storiesReducer(read, addComment.fulfilled(
      { ...comment, _id: "new" }, "add", { storyId, content: "Hi" },
    ));
    expect(added.current.item?.commentCount).toBe(2);
    expect(added.items[0].commentCount).toBe(2);
    const loading = storiesReducer(added, fetchStories.pending("refresh"));
    const fresh = storiesReducer(loading, fetchStories.fulfilled(
      { items: [{ ...firstStory, commentCount: 5 }], nextCursor: null }, "refresh", undefined,
    ));
    expect(fresh.items[0].commentCount).toBe(5);
  });

  it("keeps the cursor after a failure and appends only unseen posts on retry", () => {
    const query = { before: "older" };
    const first = { ...stateWithStories(firstStory), nextCursor: "older" };
    const loading = storiesReducer(first, fetchStories.pending("page", query));
    const failed = storiesReducer(loading, fetchStories.rejected(new Error("Offline"), "page", query));
    expect(failed.items).toEqual([firstStory]);
    expect(failed.nextCursor).toBe("older");
    const retry = storiesReducer(failed, fetchStories.pending("retry", query));
    const last = storiesReducer(retry, fetchStories.fulfilled(
      { items: [firstStory, secondStory], nextCursor: null }, "retry", query,
    ));
    expect(last.items).toEqual([firstStory, secondStory]);
    expect(last.nextCursor).toBeNull();
    expect(last.error).toBeNull();
  });

  it("ignores late pages after switching to an author's posts", () => {
    const query = { userId: secondStory.userId };
    const loading = storiesReducer(stateWithStories(firstStory), fetchStories.pending("profile", query));
    expect(loading.items).toEqual([]);
    const ready = storiesReducer(loading, fetchStories.fulfilled(
      { items: [secondStory], nextCursor: "older", total: 12 }, "profile", query,
    ));
    expect(ready.total).toBe(12);
    expect(storiesReducer(ready, fetchStories.fulfilled(
      { items: [firstStory], nextCursor: null }, "old", undefined,
    ))).toEqual(ready);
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
      storiesReducer(undefined, fetchStories.pending("request-1")),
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
