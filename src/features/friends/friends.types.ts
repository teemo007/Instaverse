export interface PublicUser {
  id: string;
  username: string;
  avatar?: string;
}

// "blocked" means the viewer blocked this user. A block set only by the other
// user reads as "none"; sending a request then fails with 403.
export type Relationship =
  | "self"
  | "none"
  | "incoming"
  | "outgoing"
  | "friends"
  | "blocked";

export interface Profile extends PublicUser {
  relationship: Relationship;
}

export interface FriendRequests {
  incoming: PublicUser[];
  outgoing: PublicUser[];
}

export type FriendAction =
  | "request"
  | "accept"
  | "decline"
  | "cancel"
  | "remove"
  | "block"
  | "unblock";
