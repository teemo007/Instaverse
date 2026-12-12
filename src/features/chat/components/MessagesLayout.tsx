import { MessageOutlined } from "@ant-design/icons";
import { Outlet, useParams } from "react-router-dom";

import Inbox from "./Inbox";
import styles from "./Messages.module.css";

// Desktop shows the inbox beside the open conversation. On phones each is
// its own screen, chosen by whether a conversation is in the URL.
const MessagesLayout = () => {
  const { conversationId } = useParams();
  return (
    <div className={conversationId ? `${styles.layout} ${styles.layoutThread}` : styles.layout}>
      <div className={styles.inboxPane}>
        <Inbox />
      </div>
      <div className={styles.threadPane}>
        <Outlet />
      </div>
    </div>
  );
};

export const NoConversation = () => (
  <div className={styles.center}>
    <div className={styles.threadEmpty}>
      <MessageOutlined className={styles.emptyIcon} />
      <p className={styles.emptyTitle}>Your messages</p>
      <p className={styles.emptyText}>Pick a conversation, or start a new one.</p>
    </div>
  </div>
);

export default MessagesLayout;
