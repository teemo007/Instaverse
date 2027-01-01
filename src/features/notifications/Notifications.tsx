import { BellOutlined, CheckOutlined, ReloadOutlined } from "@ant-design/icons";
import { Button, Spin, message } from "antd";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import UserAvatar from "../../components/ui/UserAvatar";
import { shortTime } from "../stories/format";
import { postPath } from "../stories/share";
import { fetchNotifications, markRead, type Activity } from "./notificationsSlice";
import styles from "./Notifications.module.css";

function description(item: Activity) {
  switch (item.kind) {
    case "accepted": return "accepted your friend request.";
    case "comment": return "commented on your post.";
    case "reply": return "replied to your comment.";
    case "like": {
      if (item.count === 1) return "liked your post.";
      const others = item.count - 1;
      return `and ${others} ${others === 1 ? "other" : "others"} liked your post.`;
    }
  }
}

function destination(item: Activity) {
  if (item.kind === "accepted") return item.actor ? `/users/${item.actor._id}` : null;
  if (!item.storyId) return null;
  return postPath(item.storyId) + (item.commentId ? `?comment=${item.commentId}` : "");
}

export default function Notifications() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { items, unreadCount, nextCursor, pageRequest, readRequest, failed, failedCursor, needsRefresh } =
    useAppSelector(state => state.notifications);
  const busy = Boolean(pageRequest || readRequest);
  const load = (before?: string) => void dispatch(fetchNotifications(before));

  useEffect(() => {
    const task = dispatch(fetchNotifications());
    return () => task.abort();
  }, [dispatch]);

  const read = async (item?: Activity) => {
    const path = item && destination(item);
    if (!item || item.unread) {
      const result = await dispatch(markRead(item?.id));
      if (markRead.rejected.match(result)) {
        void message.error("Couldn't mark as read. Please try again.");
        if (!path) return;
      }
    }
    if (path) navigate(path);
  };

  return (
    <section className={styles.page} aria-label="Notifications">
      <header className={styles.header}>
        <h1>Notifications</h1>
        <Button type="text" icon={<ReloadOutlined />} aria-label="Refresh notifications"
          disabled={busy} onClick={() => load()} />
      </header>
      <div className={styles.actions}>
        <span aria-live="polite">{unreadCount} unread</span>
        <Button type="link" icon={<CheckOutlined />} disabled={busy || !unreadCount}
          onClick={() => void read()}>Mark all as read</Button>
      </div>
      {needsRefresh && !busy && !failed && (
        <Button block onClick={() => load()}>Activity changed · Refresh</Button>
      )}
      <ul className={styles.list}>
        {items.map(item => {
          const name = item.actor?.username ?? "Someone";
          return (
            <li key={item.id}>
              <button type="button" className={styles.row} data-unread={item.unread}
                disabled={busy || (!destination(item) && !item.unread)} onClick={() => void read(item)}>
                <UserAvatar username={name} src={item.actor?.avatar} size={44} />
                <span className={styles.copy}>
                  <strong>{name}</strong> {description(item)}
                  {!destination(item) && " Profile unavailable."}
                  <time dateTime={item.occurredAt} title={new Date(item.occurredAt).toLocaleString()}>
                    {shortTime(item.occurredAt)}
                  </time>
                </span>
                {item.unread && <span role="img" aria-label="Unread" className={styles.dot} />}
              </button>
            </li>
          );
        })}
      </ul>
      <div className={styles.footer}>
        {failed ? (
          <div role="alert">
            <p>Couldn&apos;t load notifications.</p>
            <Button disabled={busy} onClick={() => load(failedCursor)}>Try again</Button>
          </div>
        ) : pageRequest ? <Spin /> : !items.length ? (
          <>
            <BellOutlined className={styles.bell} />
            <h2>No notifications yet</h2>
            <p>Likes, comments, replies and accepted friend requests will appear here.</p>
          </>
        ) : nextCursor ? (
          <Button disabled={busy} onClick={() => load(nextCursor)}>Load more</Button>
        ) : null}
      </div>
    </section>
  );
}
