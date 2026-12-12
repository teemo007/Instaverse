// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadedFriends, renderWithStore, stubMatchMedia } from "../../../test/renderWithStore";
import { searchUsersRequest } from "../friendsApi";
import Friends, { SEARCH_DEBOUNCE_MS } from "./Friends";

vi.mock("../friendsApi", () => ({
  fetchFriendRequestsRequest: vi.fn(),
  fetchFriendsRequest: vi.fn(),
  fetchProfileRequest: vi.fn(),
  friendActionRequest: vi.fn(),
  searchUsersRequest: vi.fn(),
}));

beforeAll(stubMatchMedia);
beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Friends page", () => {
  it("lists received and sent requests", () => {
    renderWithStore(<Friends />, {
      path: "/friends?tab=requests",
      friends: loadedFriends({
        incoming: [{ id: "u2", username: "Ann" }],
        outgoing: [{ id: "u3", username: "Bo" }],
      }),
    });
    expect(screen.getByRole("link", { name: /Ann/ })).toHaveAttribute("href", "/users/u2");
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Requested" })).toBeInTheDocument();
  });

  it("debounces search and marks existing friends", async () => {
    vi.mocked(searchUsersRequest).mockResolvedValue([
      { id: "u2", username: "Ann" },
      { id: "u4", username: "Anna" },
    ]);
    renderWithStore(<Friends />, {
      path: "/friends?tab=search",
      friends: loadedFriends({ friends: [{ id: "u2", username: "Ann" }] }),
    });
    const input = screen.getByRole("textbox", { name: "Search by username" });
    fireEvent.change(input, { target: { value: "A" } });
    fireEvent.change(input, { target: { value: "An " } });
    expect(searchUsersRequest).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS));
    expect(searchUsersRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(searchUsersRequest).mock.calls[0][0]).toBe("An");
    expect(screen.getByRole("button", { name: /Friends/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add friend/ })).toBeInTheDocument();
  });

  it("explains the search rate limit", async () => {
    vi.mocked(searchUsersRequest).mockRejectedValue({ message: "Too many requests.", status: 429 });
    renderWithStore(<Friends />, { path: "/friends?tab=search" });
    fireEvent.change(screen.getByRole("textbox", { name: "Search by username" }), {
      target: { value: "A" },
    });
    await act(() => vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS));
    expect(screen.getByRole("alert")).toHaveTextContent("searching too fast");
  });
});
