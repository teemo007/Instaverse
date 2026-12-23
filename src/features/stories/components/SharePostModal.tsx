import { CheckOutlined, LinkOutlined, SearchOutlined, ShareAltOutlined } from "@ant-design/icons";
import { Button, Drawer, Grid, Input, Modal, Spin } from "antd";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { normalizeApiError } from "../../../api/errors";
import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
import { newMessageId, shareWithFriend } from "../../chat/chatSlice";
import { fetchFriendships } from "../../friends/friendsSlice";
import styles from "./SharePostModal.module.css";

interface Props {
  storyId: string;
  onClose: () => void;
  onExternal: (copyOnly: boolean) => void;
}

interface Delivery {
  id: string;
  status: "sending" | "sent" | "failed";
  error?: string;
}

const SharePostModal = ({ storyId, onClose, onExternal }: Props) => {
  const dispatch = useAppDispatch();
  const desktop = Grid.useBreakpoint().md;
  const { friends, status } = useAppSelector(state => state.friends);
  const inbox = useAppSelector(state => state.chat.inbox);
  const [filter, setFilter] = useState("");
  const [deliveries, setDeliveries] = useState<Record<string, Delivery>>({});
  const recipients = useMemo(() => {
    const recent = new Map(inbox.map(row => [row.peerId, row.lastMessage?.createdAt ?? ""]));
    const query = filter.trim().toLowerCase();
    return friends.filter(friend => friend.username.toLowerCase().includes(query))
      .sort((a, b) => (recent.get(b.id) ?? "").localeCompare(recent.get(a.id) ?? "") ||
        a.username.localeCompare(b.username));
  }, [filter, friends, inbox]);

  const send = async (peerId: string) => {
    const previous = deliveries[peerId];
    if (previous && previous.status !== "failed") return;
    const id = previous?.id ?? newMessageId();
    const update = (delivery: Delivery) => setDeliveries(current => ({ ...current, [peerId]: delivery }));
    update({ id, status: "sending" });
    try {
      await dispatch(shareWithFriend(peerId, storyId, id));
      update({ id, status: "sent" });
    } catch (error) {
      const failure = normalizeApiError(error);
      const reason = failure.status === 404 ? "Friend unavailable" :
        failure.status === 410 ? "Post unavailable" :
        failure.status === 429 ? "Please wait before retrying" : "Couldn’t confirm delivery";
      update({ id, status: "failed", error: reason });
    }
  };

  const content = (
    <div className={styles.panel}>
      <Input
        prefix={<SearchOutlined />}
        aria-label="Search friends"
        placeholder="Search friends"
        allowClear
        value={filter}
        onChange={event => setFilter(event.target.value)}
      />
      <div className={styles.list}>
        {status === "idle" || status === "loading" ? <Spin /> :
          status === "failed" && !friends.length ? (
            <Button onClick={() => void dispatch(fetchFriendships())}>Reload friends</Button>
          ) : !friends.length ? (
            <p><Link to="/friends?tab=search" onClick={onClose}>Find friends</Link> to share posts with.</p>
          ) : !recipients.length ? <p>No friends found.</p> : null}
        {recipients.map(friend => {
          const delivery = deliveries[friend.id];
          const sent = delivery?.status === "sent";
          const sending = delivery?.status === "sending";
          const label = sent ? "Sent" : sending ? "Sending" : delivery ? "Retry" : "Send";
          return (
            <div key={friend.id} className={styles.recipient}>
              <UserAvatar username={friend.username} src={friend.avatar} size={42} />
              <div className={styles.person}>
                <strong>{friend.username}</strong>
                {delivery?.error && <span role="alert">{delivery.error}</span>}
              </div>
              <Button
                type={sent ? "default" : "primary"}
                shape="round"
                loading={sending}
                disabled={sent || sending}
                icon={sent && <CheckOutlined />}
                aria-label={label + (label === "Retry" ? " " : " to ") + friend.username}
                onClick={() => void send(friend.id)}
              >
                {label}
              </Button>
            </div>
          );
        })}
      </div>
      <div className={styles.external}>
        <Button type="text" icon={<LinkOutlined />} onClick={() => onExternal(true)}>Copy link</Button>
        <Button type="text" icon={<ShareAltOutlined />} onClick={() => onExternal(false)}>More options</Button>
      </div>
    </div>
  );

  return desktop ? (
    <Modal title="Share post" open centered onCancel={onClose} footer={null} width={440}>
      {content}
    </Modal>
  ) : (
    <Drawer title="Share post" open placement="bottom" onClose={onClose} height="auto"
      styles={{ body: { padding: "16px 20px" }, content: { borderRadius: "20px 20px 0 0" } }}>
      {content}
    </Drawer>
  );
};

export default SharePostModal;
