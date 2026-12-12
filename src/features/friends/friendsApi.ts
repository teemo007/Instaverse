import { apiClient } from "../../api/client";

import type {
  FriendAction,
  FriendRequests,
  Profile,
  PublicUser,
  Relationship,
} from "./friends.types";

const peerPath = (peerId: string) => encodeURIComponent(peerId);

export const fetchProfileRequest = async (userId: string, signal?: AbortSignal): Promise<Profile> => {
  const { data } = await apiClient.get<Profile>(`/user/${peerPath(userId)}`, { signal });
  return data;
};

export const searchUsersRequest = async (
  query: string,
  signal?: AbortSignal,
): Promise<PublicUser[]> => {
  const { data } = await apiClient.get<PublicUser[]>("/user/search", {
    params: { q: query },
    signal,
  });
  return data;
};

export const fetchFriendsRequest = async (signal?: AbortSignal): Promise<PublicUser[]> => {
  const { data } = await apiClient.get<PublicUser[]>("/friends", { signal });
  return data;
};

export const fetchFriendRequestsRequest = async (signal?: AbortSignal): Promise<FriendRequests> => {
  const { data } = await apiClient.get<FriendRequests>("/friends/requests", { signal });
  return data;
};

interface FriendRequestState {
  status: "pending" | "accepted";
  requester: string;
  recipient: string;
}

// Returns the relationship a new request produced. A request to someone who
// already asked us stays pending as *their* request rather than auto-accepting.
export const friendActionRequest = async (
  action: FriendAction,
  peerId: string,
): Promise<Relationship | null> => {
  const peer = peerPath(peerId);
  switch (action) {
    case "request": {
      const { data } = await apiClient.post<FriendRequestState>(`/friends/requests/${peer}`, {});
      if (data.status === "accepted") return "friends";
      return data.requester === peerId ? "incoming" : "outgoing";
    }
    case "accept":
    case "decline":
    case "cancel":
      await apiClient.post(`/friends/requests/${peer}/${action}`, {});
      return null;
    case "remove":
      await apiClient.delete(`/friends/${peer}`);
      return null;
    case "block":
      await apiClient.post(`/friends/blocks/${peer}`, {});
      return null;
    case "unblock":
      await apiClient.delete(`/friends/blocks/${peer}`);
      return null;
  }
};
