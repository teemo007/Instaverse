import { FormOutlined, MessageOutlined } from "@ant-design/icons";
import { Alert, Button, Input, Modal, Spin } from "antd";
import { useMemo, useState } from "react";
import { Link, NavLink } from "react-router-dom";

import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
import { shortTime } from "../../stories/format";
import { conversationPath, fetchInbox } from "../chatSlice";
import type { PublicUser } from "../../friends/friends.types";
import type { ConversationSummary } from "../chat.types";
import { useOpenConversation } from "../useChatSync";
import styles from "./Messages.module.css";

const cx = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(" ");

const newestFirst = (a: ConversationSummary, b: ConversationSummary) => {
  if (!a.lastMessage || !b.lastMessage) return a.lastMessage ? -1 : b.lastMessage ? 1 : 0;
  return b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt);
};

const InboxRow = ({ row, peer }: { row: ConversationSummary; peer: PublicUser | undefined }) => {
  const username = peer?.username;
  const viewerId = useAppSelector((state) => state.auth.user?._id);
  const name = username ?? "…";
  const last = row.lastMessage;
  const unread = row.unreadCount;
  const summary = last?.type === "post" ? "Shared a post" : last?.text;
  const preview = last
    ? `${last.sender === viewerId ? "You: " : ""}${summary}`
    : "No messages yet";
  const label = unread
    ? `${name}, ${unread} unread ${unread === 1 ? "message" : "messages"}`
    : name;

  return (
    <li>
      <NavLink
        to={conversationPath(row.id)}
        aria-label={label}
        className={({ isActive }) =>
          cx(styles.inboxRow, isActive && styles.inboxRowActive, unread > 0 && styles.unread)
        }
      >
        <UserAvatar username={username ?? "?"} src={peer?.avatar} size={48} />
        <span className={styles.inboxText}>
          <span className={styles.inboxName}>{name}</span>
          <span className={styles.inboxPreview}>{preview}</span>
        </span>
        <span className={styles.inboxMeta}>
          {last ? (
            <time dateTime={last.createdAt} className={styles.inboxTime}>
              {shortTime(last.createdAt)}
            </time>
          ) : null}
          {unread ? (
            <span className={styles.unreadCount} aria-hidden="true">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </span>
      </NavLink>
    </li>
  );
};

const NewMessageModal = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const friends = useAppSelector((state) => state.friends.friends);
  const friendsStatus = useAppSelector((state) => state.friends.status);
  const [filter, setFilter] = useState("");
  const { open: openConversation, openingId } = useOpenConversation();
  const query = filter.trim().toLowerCase();
  const shown = query
    ? friends.filter((friend) => friend.username.toLowerCase().includes(query))
    : friends;

  return (
    <Modal
      title="New message"
      open={open}
      onCancel={onClose}
      footer={null}
      destroyOnClose
      afterClose={() => setFilter("")}
    >
      <Input
        autoFocus
        allowClear
        placeholder="Search friends"
        aria-label="Search friends"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      {friendsStatus === "loading" || friendsStatus === "idle" ? (
        <div className={styles.center}>
          <Spin />
        </div>
      ) : friends.length === 0 ? (
        <p className={styles.pickerEmpty}>
          You can message friends. <Link to="/friends?tab=search" onClick={onClose}>Find people</Link>
        </p>
      ) : shown.length === 0 ? (
        <p className={styles.pickerEmpty}>No friends match “{filter.trim()}”.</p>
      ) : (
        <ul className={styles.picker}>
          {shown.map((friend) => (
            <li key={friend.id}>
              <button
                type="button"
                className={styles.pickerRow}
                disabled={openingId !== null}
                onClick={() =>
                  void openConversation(friend.id, friend.username).then((ok) => {
                    if (ok) onClose();
                  })
                }
              >
                <UserAvatar username={friend.username} src={friend.avatar} size={40} />
                <span className={styles.inboxName}>{friend.username}</span>
                {openingId === friend.id ? <Spin size="small" /> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};

const Inbox = () => {
  const dispatch = useAppDispatch();
  const { inbox, inboxStatus, inboxError } = useAppSelector((state) => state.chat);
  const friends = useAppSelector((state) => state.friends.friends);
  const [picking, setPicking] = useState(false);

  const peers = useMemo(
    () => new Map(friends.map((friend) => [friend.id, friend])),
    [friends],
  );
  const rows = useMemo(() => [...inbox].sort(newestFirst), [inbox]);

  let body;
  if (inboxStatus === "idle" || (inboxStatus === "loading" && !inbox.length)) {
    body = (
      <div className={styles.center}>
        <Spin />
      </div>
    );
  } else if (inboxStatus === "failed" && !inbox.length) {
    body = (
      <Alert
        className={styles.inboxAlert}
        type="error"
        showIcon
        message="Couldn't load your messages"
        description={inboxError?.message}
        action={
          <Button size="small" onClick={() => void dispatch(fetchInbox())}>
            Retry
          </Button>
        }
      />
    );
  } else if (!rows.length) {
    body = (
      <div className={styles.inboxEmpty}>
        <MessageOutlined className={styles.emptyIcon} />
        <p className={styles.emptyTitle}>No messages yet</p>
        <p className={styles.emptyText}>Start a conversation with one of your friends.</p>
        <Button type="primary" onClick={() => setPicking(true)}>
          New message
        </Button>
      </div>
    );
  } else {
    body = (
      <ul className={styles.inboxList}>
        {rows.map((row) => (
          <InboxRow key={row.id} row={row} peer={peers.get(row.peerId)} />
        ))}
      </ul>
    );
  }

  return (
    <section className={styles.inbox} aria-label="Inbox">
      <header className={styles.inboxHeader}>
        <h1 className={styles.inboxTitle}>Messages</h1>
        <Button
          type="text"
          shape="circle"
          icon={<FormOutlined />}
          aria-label="New message"
          onClick={() => setPicking(true)}
        />
      </header>
      {body}
      <NewMessageModal open={picking} onClose={() => setPicking(false)} />
    </section>
  );
};

export default Inbox;
