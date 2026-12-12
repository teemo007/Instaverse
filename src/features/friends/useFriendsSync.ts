import { useCallback } from "react";

import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { usePolling } from "../../app/usePolling";
import { fetchFriendships } from "./friendsSlice";

export const FRIENDS_POLL_MS = 30_000;

// Keeps the friend lists and the request badge fresh while signed in.
export const useFriendsSync = (): void => {
  const dispatch = useAppDispatch();
  const sessionKey = useAppSelector((state) => state.auth.csrfToken ?? undefined);
  const refresh = useCallback(
    (signal: AbortSignal) => dispatch(fetchFriendships(undefined, { signal })).unwrap(),
    [dispatch],
  );
  usePolling(refresh, FRIENDS_POLL_MS, { enabled: Boolean(sessionKey), sessionKey });
};
