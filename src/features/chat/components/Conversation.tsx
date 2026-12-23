import { ArrowDownOutlined, ArrowLeftOutlined, ExclamationCircleOutlined } from "@ant-design/icons";
import { Alert, Button, Spin } from "antd";
import moment from "moment";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import { usePolling } from "../../../app/usePolling";
import UserAvatar from "../../../components/ui/UserAvatar";
import { fetchProfileRequest } from "../../friends/friendsApi";
import {
  discardMessage,
  loadOlderMessages,
  markVisibleRead,
  peerIdOf,
  reopenThread,
  retryMessage,
  selectThread,
  sendNewMessage,
  syncThread,
} from "../chatSlice";
import type { PublicUser } from "../../friends/friends.types";
import type { ChatMessage, PendingMessage } from "../chat.types";
import SharedPostCard from "./SharedPostCard";
import Composer from "./Composer";
import styles from "./Messages.module.css";

export const THREAD_POLL_MS = 3_000;
// Messages from one sender closer together than this share a group.
const GROUP_GAP_MS = 5 * 60_000;
const NEAR_BOTTOM_PX = 80;

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

type Item =
  | { kind: "day"; key: string; label: string }
  | {
      kind: "message";
      key: string;
      text: string;
      card?: ChatMessage;
      createdAt: string;
      mine: boolean;
      unreadSequence?: number;
      groupStart: boolean;
      groupEnd: boolean;
      pending?: PendingMessage;
    };

const dayLabel = (date: moment.Moment): string => {
  const today = moment().startOf("day");
  if (date.isSame(today, "day")) return "Today";
  if (date.isSame(today.clone().subtract(1, "day"), "day")) return "Yesterday";
  return date.format(date.isSame(today, "year") ? "ddd, MMM D" : "MMM D, YYYY");
};

const buildItems = (
  messages: ChatMessage[],
  pending: PendingMessage[],
  viewerId: string | undefined,
): Item[] => {
  const rows = [
    ...messages.map((message) => ({
      key: `m${message.sequence}`,
      sender: message.sender,
      text: message.text,
      card: message.type === "post" ? message : undefined,
      createdAt: message.createdAt,
      pending: undefined as PendingMessage | undefined,
      unreadSequence: message.sender !== viewerId && !message.readAt ? message.sequence : undefined,
    })),
    ...pending.map((item) => ({
      key: `p${item.clientMessageId}`,
      sender: viewerId ?? "",
      text: item.text,
      card: undefined,
      createdAt: item.createdAt,
      pending: item,
      unreadSequence: undefined,
    })),
  ];

  const items: Item[] = [];
  rows.forEach((row, index) => {
    const at = moment(row.createdAt);
    const previous = rows[index - 1];
    const next = rows[index + 1];
    const newDay = !previous || !at.isSame(previous.createdAt, "day");
    if (newDay) items.push({ kind: "day", key: `d${row.key}`, label: dayLabel(at) });
    const joinsPrevious =
      !newDay && previous.sender === row.sender && at.diff(previous.createdAt) < GROUP_GAP_MS;
    const joinsNext =
      next !== undefined &&
      next.sender === row.sender &&
      at.isSame(next.createdAt, "day") &&
      moment(next.createdAt).diff(at) < GROUP_GAP_MS;
    items.push({
      kind: "message",
      key: row.key,
      text: row.text,
      card: row.card,
      createdAt: row.createdAt,
      mine: row.sender === viewerId,
      unreadSequence: row.unreadSequence,
      groupStart: !joinsPrevious,
      groupEnd: !joinsNext,
      pending: row.pending,
    });
  });
  return items;
};

const usePeer = (peerId: string): PublicUser | null => {
  const friendsLoaded = useAppSelector((state) => state.friends.status === "succeeded");
  const listed = useAppSelector(
    (state) => state.friends.friends.find((friend) => friend.id === peerId),
  );
  const [fetched, setFetched] = useState<PublicUser | null>(null);

  // Former friends drop out of the list, so ask the profile endpoint.
  useEffect(() => {
    if (listed || !friendsLoaded) return undefined;
    let current = true;
    fetchProfileRequest(peerId)
      .then((profile) => {
        if (current) setFetched({ id: profile.id, username: profile.username, avatar: profile.avatar });
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [friendsLoaded, listed, peerId]);

  return listed ?? fetched;
};

interface ThreadProps {
  conversationId: string;
  peerId: string;
}

const Thread = ({ conversationId, peerId }: ThreadProps) => {
  const dispatch = useAppDispatch();
  const viewerId = useAppSelector((state) => state.auth.user?._id);
  const thread = useAppSelector((state) => selectThread(state, conversationId));
  const peer = usePeer(peerId);
  const peerName = peer?.username ?? null;
  const displayName = peerName ?? "…";

  const listRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const restoreFromBottomRef = useRef<number | null>(null);
  const scrolledInitiallyRef = useRef(false);
  const [showJump, setShowJump] = useState(false);

  // A conversation closed earlier may be open again after re-friending.
  useEffect(() => {
    dispatch(reopenThread(conversationId));
  }, [conversationId, dispatch]);

  const sync = useCallback(() => dispatch(syncThread(conversationId)).unwrap(), [conversationId, dispatch]);
  usePolling(sync, THREAD_POLL_MS, { enabled: !thread.unavailable });

  const loadOlder = useCallback(() => {
    const list = listRef.current;
    if (!list || !thread.hasOlder || thread.loadingOlder) return;
    restoreFromBottomRef.current = list.scrollHeight - list.scrollTop;
    void dispatch(loadOlderMessages(conversationId));
  }, [conversationId, dispatch, thread.hasOlder, thread.loadingOlder]);

  useEffect(() => {
    const list = listRef.current;
    const sentinel = sentinelRef.current;
    // After a failure, scrolling up must not retry in a loop; the button does.
    if (
      !list ||
      !sentinel ||
      !thread.hasOlder ||
      thread.olderError ||
      typeof IntersectionObserver === "undefined"
    ) {
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && scrolledInitiallyRef.current) loadOlder();
      },
      { root: list, rootMargin: "200px 0px 0px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadOlder, thread.hasOlder, thread.olderError]);

  const items = useMemo(
    () => buildItems(thread.messages, thread.pending, viewerId),
    [thread.messages, thread.pending, viewerId],
  );

  useEffect(() => {
    const list = listRef.current;
    if (!list || thread.unavailable || typeof IntersectionObserver === "undefined") return;
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (!active || document.hidden) return;
      let sequence = 0;
      for (const entry of entries) {
        if (entry.isIntersecting && entry.intersectionRect.height > 0) {
          sequence = Math.max(sequence, Number((entry.target as HTMLElement).dataset.unreadSequence));
        }
      }
      if (sequence > 0) dispatch(markVisibleRead(conversationId, sequence));
    });
    const observe = () => {
      observer.disconnect();
      if (!document.hidden) {
        list.querySelectorAll("[data-unread-sequence]").forEach(node => observer.observe(node));
      }
    };
    observe();
    document.addEventListener("visibilitychange", observe);
    return () => {
      active = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", observe);
    };
  }, [conversationId, dispatch, items, thread.unavailable]);

  const firstSequence = thread.messages[0]?.sequence ?? 0;
  const newest = thread.messages[thread.messages.length - 1];
  const lastSequence = newest?.sequence ?? 0;
  const newestIsPeer = Boolean(newest && newest.sender !== viewerId);
  const pendingCount = thread.pending.length;
  // A failed send grows its row; keep the bottom in view when it changes.
  const pendingStatus = thread.pending.map((item) => item.status).join();
  const previousRef = useRef({ firstSequence, lastSequence, pendingCount });

  useLayoutEffect(() => {
    const list = listRef.current;
    const previous = previousRef.current;
    previousRef.current = { firstSequence, lastSequence, pendingCount };
    if (!list) return;

    if (restoreFromBottomRef.current !== null && firstSequence !== previous.firstSequence) {
      // Older messages went in above; keep the same message in view.
      list.scrollTop = list.scrollHeight - restoreFromBottomRef.current;
      restoreFromBottomRef.current = null;
      return;
    }
    if (!scrolledInitiallyRef.current) {
      if (thread.status === "succeeded") {
        list.scrollTop = list.scrollHeight;
        scrolledInitiallyRef.current = true;
      }
      return;
    }
    const sentOne = pendingCount > previous.pendingCount;
    if (sentOne || atBottomRef.current) {
      list.scrollTop = list.scrollHeight;
    } else if (lastSequence !== previous.lastSequence && newestIsPeer) {
      setShowJump(true);
    }
  }, [firstSequence, lastSequence, newestIsPeer, pendingCount, pendingStatus, thread.status]);

  const onScroll = () => {
    const list = listRef.current;
    if (!list) return;
    atBottomRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < NEAR_BOTTOM_PX;
    if (atBottomRef.current) setShowJump(false);
  };

  const jumpToBottom = () => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    atBottomRef.current = true;
    setShowJump(false);
  };

  const loading = thread.status === "idle" || thread.status === "loading";
  const failed = thread.status === "failed";

  return (
    <section className={styles.thread} aria-label={`Conversation with ${displayName}`}>
      <header className={styles.threadHeader}>
        <Link to="/messages" className={styles.back} aria-label="Back to messages">
          <ArrowLeftOutlined />
        </Link>
        <Link to={`/u/${peerId}`} className={styles.peer}>
          <UserAvatar username={peerName ?? "?"} src={peer?.avatar} size={36} />
          <span className={styles.peerName}>{displayName}</span>
        </Link>
      </header>

      <div className={styles.messageList} ref={listRef} onScroll={onScroll}>
        {loading ? (
          <div className={styles.center}>
            <Spin />
          </div>
        ) : failed ? (
          <div className={styles.center}>
            <Alert
              type="error"
              showIcon
              message="Couldn't load messages"
              description={thread.error?.message}
              action={
                <Button size="small" onClick={() => void dispatch(syncThread(conversationId))}>
                  Retry
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div ref={sentinelRef} className={styles.older}>
              {thread.hasOlder ? (
                <Button size="small" type="text" loading={thread.loadingOlder} onClick={loadOlder}>
                  Load earlier messages
                </Button>
              ) : items.length ? (
                <span className={styles.threadStart}>
                  This is the start of your conversation with {displayName}.
                </span>
              ) : null}
              {thread.olderError ? (
                <span className={styles.olderError}>Couldn&apos;t load earlier messages.</span>
              ) : null}
            </div>
            {items.length === 0 && !thread.unavailable ? (
              <div className={styles.threadEmpty}>
                <UserAvatar username={peerName ?? "?"} src={peer?.avatar} size={72} />
                <p className={styles.emptyTitle}>{displayName}</p>
                <p className={styles.emptyText}>Say hi to start the conversation.</p>
              </div>
            ) : null}
            <ol className={styles.messages} aria-label="Messages" aria-live="polite">
              {items.map((item) =>
                item.kind === "day" ? (
                  <li key={item.key} className={styles.day}>
                    {item.label}
                  </li>
                ) : (
                  <MessageBubble
                    key={item.key}
                    item={item}
                    onRetry={(pending) => void dispatch(retryMessage(conversationId, pending))}
                    onDiscard={(pending) =>
                      dispatch(
                        discardMessage({
                          conversationId,
                          clientMessageId: pending.clientMessageId,
                        }),
                      )
                    }
                  />
                ),
              )}
            </ol>
          </>
        )}
      </div>

      {showJump ? (
        <Button
          className={styles.jump}
          shape="round"
          size="small"
          icon={<ArrowDownOutlined />}
          onClick={jumpToBottom}
        >
          New messages
        </Button>
      ) : null}

      {thread.unavailable ? (
        <Alert
          className={styles.closed}
          type="warning"
          showIcon
          message="You can't message this person"
          description={`You and ${displayName} aren't friends right now, so this conversation is closed.`}
        />
      ) : null}
      <Composer
        disabled={thread.unavailable || thread.status !== "succeeded"}
        placeholder={peerName ? `Message ${peerName}…` : "Message…"}
        onSend={(text) => void dispatch(sendNewMessage(conversationId, text))}
      />
    </section>
  );
};

interface MessageBubbleProps {
  item: Extract<Item, { kind: "message" }>;
  onRetry: (pending: PendingMessage) => void;
  onDiscard: (pending: PendingMessage) => void;
}

const MessageBubble = ({ item, onRetry, onDiscard }: MessageBubbleProps) => {
  const time = moment(item.createdAt);
  const pending = item.pending;
  const failed = pending?.status === "failed";
  return (
    <li
      data-unread-sequence={item.unreadSequence}
      className={cx(
        styles.messageRow,
        item.mine ? styles.mine : styles.theirs,
        item.groupStart && styles.groupStart,
      )}
    >
      {item.card ? <SharedPostCard message={item.card} /> : (
        <div
          className={cx(
            styles.bubble,
            pending?.status === "sending" && styles.sending,
            failed && styles.failed,
          )}
          title={time.format("LLL")}
        >
          {item.text}
        </div>
      )}
      {pending && failed ? (
        <div className={styles.failure} role="alert">
          <span className={styles.failureText}>
            <ExclamationCircleOutlined /> {pending.error ?? "Not sent."}
          </span>
          <span className={styles.failureActions}>
            <button type="button" className={styles.linkButton} onClick={() => onRetry(pending)}>
              Retry
            </button>
            <button type="button" className={styles.linkButton} onClick={() => onDiscard(pending)}>
              Delete
            </button>
          </span>
        </div>
      ) : item.groupEnd ? (
        <time className={styles.time} dateTime={item.createdAt}>
          {pending ? "Sending…" : time.format("h:mm A")}
        </time>
      ) : null}
    </li>
  );
};

const Conversation = () => {
  const { conversationId = "" } = useParams();
  const viewerId = useAppSelector((state) => state.auth.user?._id);
  const peerId = peerIdOf(conversationId, viewerId);

  if (!peerId) {
    return (
      <section className={styles.thread}>
        <div className={styles.center}>
          <div className={styles.threadEmpty}>
            <p className={styles.emptyTitle}>Conversation not found</p>
            <Link to="/messages">Back to messages</Link>
          </div>
        </div>
      </section>
    );
  }
  return <Thread key={conversationId} conversationId={conversationId} peerId={peerId} />;
};

export default Conversation;
