// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { signedInAuth, stubMatchMedia } from "../../../test/renderWithStore";
import { authReducer } from "../../auth/authSlice";
import { fetchStoriesRequest } from "../../stories/storiesApi";
import { storiesReducer } from "../../stories/storiesSlice";
import type { Profile as PublicProfile } from "../friends.types";
import { fetchProfileRequest } from "../friendsApi";
import { friendsReducer } from "../friendsSlice";
import Profile from "./Profile";

vi.mock("../../stories/storiesApi", () => ({
  fetchStoriesRequest: vi.fn().mockResolvedValue({ items: [], nextCursor: null, total: 0 }),
}));

vi.mock("../friendsApi", async (importOriginal) => ({
  ...await importOriginal<typeof import("../friendsApi")>(),
  fetchProfileRequest: vi.fn(),
}));

beforeAll(stubMatchMedia);
afterEach(cleanup);

it("keeps the new profile visible when a retry for the previous URL completes late", async () => {
  let finishRetry!: (value: PublicProfile) => void;
  vi.mocked(fetchProfileRequest)
    .mockRejectedValueOnce({status: 500, message: "Offline"})
    .mockImplementationOnce(() => new Promise(resolve => { finishRetry = resolve; }))
    .mockResolvedValueOnce({ id: "b", username: "Bob", relationship: "none" });

  const store = configureStore({
    reducer: { auth: authReducer, friends: friendsReducer, stories: storiesReducer },
    preloadedState: { auth: signedInAuth },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/users/a"]}>
        <Link to="/users/b">Next profile</Link>
        <Routes><Route path="/users/:userId" element={<Profile />} /></Routes>
      </MemoryRouter>
    </Provider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  fireEvent.click(screen.getByText("Next profile"));
  await screen.findByRole("heading", { name: "Bob" });
  expect(fetchStoriesRequest).toHaveBeenCalledWith({ userId: "b" });
  await act(() => finishRetry({ id: "a", username: "Alice", relationship: "friends" }));
  expect(screen.getByRole("heading", { name: "Bob" })).toBeInTheDocument();
});

it("retries the same author cursor and keeps earlier posts through the last page", async () => {
  vi.mocked(fetchProfileRequest).mockResolvedValueOnce({ id: "b", username: "Bob", relationship: "none" });
  const post = {
    _id: "first", userId: "b", username: "Bob", caption: "First", likes: [], commentCount: 0,
    image: "https://example.test/photo.jpg", postDate: "2026-01-01T00:00:00.000Z",
  };
  vi.mocked(fetchStoriesRequest)
    .mockResolvedValueOnce({ items: [post], nextCursor: "older", total: 2 })
    .mockRejectedValueOnce({ status: 500, message: "Offline" })
    .mockResolvedValueOnce({ items: [{ ...post, _id: "second", caption: "Second" }], nextCursor: null, total: 2 });
  const store = configureStore({
    reducer: { auth: authReducer, friends: friendsReducer, stories: storiesReducer },
    preloadedState: { auth: signedInAuth },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/users/b"]}>
        <Routes><Route path="/users/:userId" element={<Profile />} /></Routes>
      </MemoryRouter>
    </Provider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await screen.findByRole("button", { name: "Open post: Second" });
  expect(screen.getByRole("button", { name: "Open post: First" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  expect(vi.mocked(fetchStoriesRequest).mock.calls.slice(-2)).toEqual([
    [{ userId: "b", before: "older" }],
    [{ userId: "b", before: "older" }],
  ]);
});
