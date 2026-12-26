import { describe, expect, it } from "vitest";

import { userUpdated } from "../auth/authSlice";
import { authReducer } from "../auth/authSlice";
import type { Comment } from "../comments/comment.types";
import { commentsReducer } from "../comments/commentsSlice";
import type { Story } from "../stories/story.types";
import { storiesReducer } from "../stories/storiesSlice";
import { signedInAuth } from "../../test/renderWithStore";

const photo = "https://ik.imagekit.io/test/instaverse/avatars/me/new.webp";
const me = { ...signedInAuth.user!, avatar: photo };

const story = (id: string, userId: string): Story => ({
  _id: id, caption: "", username: userId, userId, image: "https://x.test/p.jpg",
  likes: [], postDate: "2026-12-01T00:00:00.000Z", commentCount: 0,
});
const comment = (id: string, userId: string): Comment => ({
  _id: id, story_id: "s1", user_id: { _id: userId, username: userId }, content: "hi",
  createdAt: "2026-12-01T00:00:00.000Z", parentId: null, replies: [],
} as unknown as Comment);

describe("a new avatar", () => {
  it("replaces the signed-in user's avatar only", () => {
    expect(authReducer(signedInAuth, userUpdated(me)).user?.avatar).toBe(photo);
    const other = { ...me, _id: "someone-else" };
    expect(authReducer(signedInAuth, userUpdated(other)).user?.avatar).toBeUndefined();
  });

  it("shows on the user's loaded posts and comments, not on anyone else's", () => {
    const stories = storiesReducer(
      { ...storiesReducer(undefined, { type: "init" }), items: [story("s1", "me"), story("s2", "ann")] },
      userUpdated(me),
    );
    expect(stories.items.map((item) => item.avatar)).toEqual([photo, undefined]);

    const comments = commentsReducer(
      { ...commentsReducer(undefined, { type: "init" }), byStoryId: { s1: [comment("c1", "me"), comment("c2", "ann")] } },
      userUpdated(me),
    );
    expect(comments.byStoryId.s1?.map((item) => item.user_id?.avatar)).toEqual([photo, undefined]);
  });
});
