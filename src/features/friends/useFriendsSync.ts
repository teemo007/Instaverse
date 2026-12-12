import { useCallback } from "react";

import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { usePolling } from "../../app/usePolling";
import { fetchFriendships } from "./friendsSlice";

export const FRIENDS_POLL_MS = 30_000;

// Keeps the friend lists and the request badge fresh while signed in.
export const useFriendsSync = (): void => {
  const dispatch = useAppDispatch();
  const signedIn = useAppSelector((state) => Boolean(state.auth.user));
  const refresh = useCallback(
    () => dispatch(fetchFriendships()).unwrap(),
    [dispatch],
  );
  usePolling(refresh, FRIENDS_POLL_MS, { enabled: signedIn });
};
