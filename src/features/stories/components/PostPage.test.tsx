// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { message } from "antd";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { signedInAuth, stubMatchMedia } from "../../../test/renderWithStore";
import { authReducer, type AuthState } from "../../auth/authSlice";
import type { AuthRouteState } from "../../auth/components/AuthForm.types";
import { fetchCommentsRequest } from "../../comments/commentsApi";
import { commentsReducer } from "../../comments/commentsSlice";
import { ComposerContext } from "../composer/composerContext";
import { shortTime } from "../format";
import { deleteStoryRequest, fetchStoryRequest, likeStoryRequest } from "../storiesApi";
import { storiesReducer } from "../storiesSlice";
import type { Story } from "../story.types";
import PostPage from "./PostPage";

vi.mock("../storiesApi", async (importOriginal) => ({
  ...await importOriginal<typeof import("../storiesApi")>(),
  fetchStoryRequest: vi.fn(),
  likeStoryRequest: vi.fn(),
  deleteStoryRequest: vi.fn(),
}));
vi.mock("../../comments/commentsApi", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../comments/commentsApi")>(),
  fetchCommentsRequest: vi.fn(),
}));

const post: Story = {
  _id: "507f191e810c19729de860ea",
  caption: "Sunset at the pier",
  username: "Alice",
  userId: "alice",
  image: "https://ik.imagekit.io/test/sunset.jpg",
  likes: [],
  postDate: "2026-12-01T12:00:00.000Z",
  commentCount: 0,
};

const signedOut: AuthState = { ...signedInAuth, user: null, csrfToken: null };

const SignInPage = () => {
  const state = useLocation().state as AuthRouteState | null;
  return <p>Sign in, then return to {state?.from}</p>;
};

const renderPost = (id = post._id, auth: AuthState = signedOut) => {
  const store = configureStore({
    reducer: { auth: authReducer, stories: storiesReducer, comments: commentsReducer },
    preloadedState: { auth },
  });
  render(
    <Provider store={store}>
      <ComposerContext.Provider value={{ openCreate: vi.fn(), openEdit: vi.fn() }}>
        <MemoryRouter initialEntries={[`/p/${id}`]}>
          <Routes>
            <Route path="/" element={<p>Feed</p>} />
            <Route path="/p/:storyId" element={<PostPage />} />
            <Route path="/authForm" element={<SignInPage />} />
          </Routes>
        </MemoryRouter>
      </ComposerContext.Provider>
    </Provider>,
  );
  return store;
};

beforeAll(stubMatchMedia);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "clipboard");
});

describe("PostPage", () => {
  it("shows a shared post to a signed-out visitor", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue(post);
    renderPost();

    expect(screen.getByLabelText("Loading post")).toBeInTheDocument();
    expect(await screen.findByRole("article", { name: "Post by Alice" })).toBeInTheDocument();
    expect(screen.getByText("Sunset at the pier")).toBeInTheDocument();
    expect(fetchStoryRequest).toHaveBeenLastCalledWith(post._id, expect.any(AbortSignal));
    expect(screen.getByRole("link", { name: shortTime(post.postDate) }))
      .toHaveAttribute("href", `/p/${post._id}`);
  });

  it.each([404, 400])("says the post isn't available for a %i", async (status) => {
    vi.mocked(fetchStoryRequest).mockRejectedValue({ message: "Story not found.", status });
    renderPost("missing");

    expect(await screen.findByRole("heading", { name: "This post isn't available" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to feed" })).toHaveAttribute("href", "/");
  });

  it("offers a retry when loading fails for another reason", async () => {
    vi.mocked(fetchStoryRequest)
      .mockRejectedValueOnce({ message: "Network Error" })
      .mockResolvedValue(post);
    renderPost();

    expect(await screen.findByRole("heading", { name: "Couldn't load this post" })).toBeInTheDocument();
    expect(screen.getByText("Network Error")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("article", { name: "Post by Alice" })).toBeInTheDocument();
  });

  it("copies the link with a toast where there is no share sheet", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue(post);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    vi.spyOn(message, "success").mockImplementation(() => Promise.resolve(true) as never);
    renderPost();

    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    await waitFor(() => expect(message.success).toHaveBeenCalledWith("Link copied"));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/p/${post._id}`);
  });

  it("returns a signed-out visitor to the post after signing in", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue(post);
    renderPost();

    fireEvent.click(await screen.findByRole("button", { name: "Like" }));
    expect(await screen.findByText(`Sign in, then return to /p/${post._id}`)).toBeInTheDocument();
  });

  it("loads comments only when the visitor opens them", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue({ ...post, commentCount: 2 });
    vi.mocked(fetchCommentsRequest).mockResolvedValue([]);
    renderPost(post._id, signedInAuth);

    const open = await screen.findByRole("button", { name: "View all 2 comments" });
    expect(fetchCommentsRequest).not.toHaveBeenCalled();
    fireEvent.click(open);
    expect(fetchCommentsRequest).toHaveBeenCalledExactlyOnceWith(post._id);
    expect(await screen.findByText("No comments yet.")).toBeInTheDocument();
  });

  it("opens the thread and highlights a reply from a notification", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue(post);
    const base = {
      story_id: post._id, createdAt: post.postDate, user_id: { username: "Alice" },
    };
    vi.mocked(fetchCommentsRequest).mockResolvedValue([
      { ...base, _id: "root", parentId: null, replies: ["child"], content: "First" },
      { ...base, _id: "child", parentId: "root", replies: [], content: "Second" },
    ]);
    renderPost(post._id + "?comment=child", signedInAuth);
    expect((await screen.findByText("Second")).closest("li")).toHaveAttribute("aria-current", "true");
    expect(screen.getByText("Hide replies")).toBeInTheDocument();
  });

  it("likes a post that isn't in the feed", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue(post);
    vi.mocked(fetchCommentsRequest).mockResolvedValue([]);
    vi.mocked(likeStoryRequest).mockResolvedValue({ ...post, likes: ["me"] });
    renderPost(post._id, signedInAuth);

    fireEvent.click(await screen.findByRole("button", { name: "Like" }));
    expect(await screen.findByRole("button", { name: "Unlike" })).toBeInTheDocument();
    expect(screen.getByText("1 like")).toBeInTheDocument();
  });

  it("goes back to the feed after the owner deletes the post", async () => {
    vi.mocked(fetchStoryRequest).mockResolvedValue({ ...post, userId: "me", username: "Me" });
    vi.mocked(fetchCommentsRequest).mockResolvedValue([]);
    vi.mocked(deleteStoryRequest).mockResolvedValue(undefined);
    vi.spyOn(message, "success").mockImplementation(() => Promise.resolve(true) as never);
    renderPost(post._id, signedInAuth);

    fireEvent.click(await screen.findByRole("button", { name: "More options" }));
    fireEvent.click(await screen.findByText("Delete"));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Feed")).toBeInTheDocument();
  });
});
