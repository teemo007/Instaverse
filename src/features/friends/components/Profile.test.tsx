// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { signedInAuth, stubMatchMedia } from "../../../test/renderWithStore";
import { authReducer } from "../../auth/authSlice";
import { initialCurrentStory, storiesReducer } from "../../stories/storiesSlice";
import type { Profile as PublicProfile } from "../friends.types";
import { fetchProfileRequest } from "../friendsApi";
import { friendsReducer } from "../friendsSlice";
import Profile from "./Profile";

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
    preloadedState: { auth: signedInAuth, stories: { items: [], status: "succeeded" as const, error: null, current: initialCurrentStory } },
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
  await act(() => finishRetry({ id: "a", username: "Alice", relationship: "friends" }));
  expect(screen.getByRole("heading", { name: "Bob" })).toBeInTheDocument();
});
