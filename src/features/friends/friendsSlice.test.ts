import { configureStore } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";

import { authReducer, sessionExpired, signIn } from "../auth/authSlice";
import type { RootState } from "../../app/store";
import { fetchFriendships, friendsReducer, selectRelationship } from "./friendsSlice";

const lists = (username: string) => ({
  friends: [{ id: "f1", username }],
  incoming: [{ id: "in1", username: "In" }],
  outgoing: [{ id: "out1", username: "Out" }],
});

const makeStore = () =>
  configureStore({
    reducer: { auth: authReducer, friends: friendsReducer },
    preloadedState: {
      auth: {
        user: { _id: "me", username: "Me", email: "me@example.com" },
        csrfToken: "csrf",
        status: "succeeded" as const,
        initialized: true,
        error: null,
      },
    },
  });

describe("friendsSlice", () => {
  it("ignores a response that a newer refresh has replaced", () => {
    const store = makeStore();
    store.dispatch(fetchFriendships.pending("old", undefined));
    store.dispatch(fetchFriendships.pending("new", undefined));
    store.dispatch(fetchFriendships.fulfilled(lists("New"), "new", undefined));
    store.dispatch(fetchFriendships.fulfilled(lists("Old"), "old", undefined));
    expect(store.getState().friends.friends[0].username).toBe("New");
  });

  it("derives relationships from the lists", () => {
    const store = makeStore();
    store.dispatch(fetchFriendships.pending("r", undefined));
    store.dispatch(fetchFriendships.fulfilled(lists("F"), "r", undefined));
    const state = store.getState() as unknown as RootState;
    expect(selectRelationship(state, "me")).toBe("self");
    expect(selectRelationship(state, "f1")).toBe("friends");
    expect(selectRelationship(state, "in1")).toBe("incoming");
    expect(selectRelationship(state, "out1")).toBe("outgoing");
    expect(selectRelationship(state, "stranger")).toBe("none");
  });

  it("discards previous-account lists and pending responses on a direct account switch", () => {
    const store = makeStore();
    store.dispatch(fetchFriendships.pending("first", undefined));
    store.dispatch(fetchFriendships.fulfilled(lists("Previous friend"), "first", undefined));
    store.dispatch(fetchFriendships.pending("slow", undefined));
    store.dispatch(signIn.fulfilled({
      user: { _id: "new", username: "New", email: "new@example.com" }, csrfToken: "new-token",
    }, "sign-in", { email: "new@example.com", password: "test-password" }));
    store.dispatch(fetchFriendships.fulfilled(lists("Late previous friend"), "slow", undefined));
    expect(store.getState().friends).toMatchObject({ friends: [], incoming: [], outgoing: [], status: "idle" });
  });

  it("clears the lists when the session expires", () => {
    const store = makeStore();
    store.dispatch(fetchFriendships.pending("r", undefined));
    store.dispatch(fetchFriendships.fulfilled(lists("F"), "r", undefined));
    store.dispatch(sessionExpired());
    expect(store.getState().friends).toMatchObject({ friends: [], incoming: [], status: "idle" });
  });
});
