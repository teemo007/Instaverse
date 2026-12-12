// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { message } from "antd";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { renderWithStore, stubMatchMedia } from "../../../test/renderWithStore";
import {
  fetchFriendRequestsRequest,
  fetchFriendsRequest,
  friendActionRequest,
} from "../friendsApi";
import type { Relationship } from "../friends.types";
import FriendButton from "./FriendButton";

vi.mock("../friendsApi", () => ({
  fetchFriendRequestsRequest: vi.fn(),
  fetchFriendsRequest: vi.fn(),
  fetchProfileRequest: vi.fn(),
  friendActionRequest: vi.fn(),
  searchUsersRequest: vi.fn(),
}));

beforeAll(stubMatchMedia);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const renderButton = (relationship: Relationship, onChanged = vi.fn()) => {
  vi.mocked(fetchFriendsRequest).mockResolvedValue([]);
  vi.mocked(fetchFriendRequestsRequest).mockResolvedValue({ incoming: [], outgoing: [] });
  renderWithStore(
    <FriendButton userId="u2" username="Ann" relationship={relationship} showMore onChanged={onChanged} />,
  );
  return onChanged;
};

describe("FriendButton", () => {
  it.each([
    ["none", ["Add friend"]],
    ["outgoing", ["Requested"]],
    ["incoming", ["Accept", "Decline"]],
    ["friends", ["Friends"]],
    ["blocked", ["Unblock"]],
  ] as const)("shows the %s actions", (relationship, labels) => {
    renderButton(relationship);
    labels.forEach((label) =>
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeInTheDocument(),
    );
  });

  it("renders nothing for the viewer", () => {
    renderButton("self");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("sends a request, refreshes the lists and notifies the parent", async () => {
    vi.mocked(friendActionRequest).mockResolvedValue("outgoing");
    const success = vi.spyOn(message, "success");
    const onChanged = renderButton("none");
    fireEvent.click(screen.getByRole("button", { name: /Add friend/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(friendActionRequest).toHaveBeenCalledWith("request", "u2");
    expect(fetchFriendsRequest).toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith("Friend request sent to Ann.");
  });

  it("explains when the other user had already sent a request", async () => {
    vi.mocked(friendActionRequest).mockResolvedValue("incoming");
    const info = vi.spyOn(message, "info");
    renderButton("none");
    fireEvent.click(screen.getByRole("button", { name: /Add friend/ }));
    await waitFor(() => expect(info).toHaveBeenCalled());
  });

  it("shows a friendly error when the request is refused", async () => {
    vi.mocked(friendActionRequest).mockRejectedValue({ message: "Request unavailable.", status: 403 });
    const error = vi.spyOn(message, "error");
    renderButton("none");
    fireEvent.click(screen.getByRole("button", { name: /Add friend/ }));
    await waitFor(() =>
      expect(error).toHaveBeenCalledWith("You can't send Ann a friend request."),
    );
  });

  it("accepts an incoming request", async () => {
    vi.mocked(friendActionRequest).mockResolvedValue(null);
    renderButton("incoming");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(friendActionRequest).toHaveBeenCalledWith("accept", "u2"));
  });

  it("asks before cancelling a sent request", async () => {
    vi.mocked(friendActionRequest).mockResolvedValue(null);
    renderButton("outgoing");
    fireEvent.click(screen.getByRole("button", { name: "Requested" }));
    expect(friendActionRequest).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel request" }));
    await waitFor(() => expect(friendActionRequest).toHaveBeenCalledWith("cancel", "u2"));
  });
});
