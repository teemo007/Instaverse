import { message } from "antd";
import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import type { AppError } from "../../api/api.types";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { usePolling } from "../../app/usePolling";
import { conversationPath, fetchInbox, openConversation } from "./chatSlice";

export const INBOX_POLL_MS = 30_000;
export const INBOX_ACTIVE_POLL_MS = 10_000;

// Keeps the inbox and the unread badge fresh while signed in, faster while
// the messages pages are open.
export const useChatSync = (): void => {
  const dispatch = useAppDispatch();
  const signedIn = useAppSelector((state) => Boolean(state.auth.user));
  const onMessages = useLocation().pathname.startsWith("/messages");
  const refresh = useCallback(() => dispatch(fetchInbox()).unwrap(), [dispatch]);
  usePolling(refresh, onMessages ? INBOX_ACTIVE_POLL_MS : INBOX_POLL_MS, {
    enabled: signedIn,
  });
};

const openErrorMessage = (error: AppError, username: string): string => {
  if (error.status === 404) return `You can only message friends. ${username} isn't one right now.`;
  return error.message;
};

// Opens (or creates) the conversation with a friend and goes to it.
export const useOpenConversation = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [openingId, setOpeningId] = useState<string | null>(null);

  const open = useCallback(
    async (peerId: string, username: string): Promise<boolean> => {
      setOpeningId(peerId);
      try {
        const id = await dispatch(openConversation(peerId)).unwrap();
        navigate(conversationPath(id));
        return true;
      } catch (error) {
        void message.error(openErrorMessage(error as AppError, username));
        return false;
      } finally {
        setOpeningId(null);
      }
    },
    [dispatch, navigate],
  );

  return { open, openingId };
};
