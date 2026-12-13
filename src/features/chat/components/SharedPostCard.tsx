import { ArrowRightOutlined } from "@ant-design/icons";
import { Link } from "react-router-dom";

import UserAvatar from "../../../components/ui/UserAvatar";
import { getStoryImageUrl } from "../../stories/images";
import { postPath } from "../../stories/share";
import type { ChatMessage } from "../chat.types";
import styles from "./SharedPostCard.module.css";

const SharedPostCard = ({ message }: { message: ChatMessage }) => {
  const { storyId, post } = message;
  if (!post || !storyId) return <span className={styles.unavailable}>Post unavailable</span>;

  return (
    <Link to={postPath(storyId)} className={styles.card} aria-label={`View post by ${post.username}`}>
      <span className={styles.author}>
        <UserAvatar username={post.username} src={post.avatar} size={26} />
        <strong>{post.username}</strong>
      </span>
      <img className={styles.photo} loading="lazy" alt="" src={getStoryImageUrl(post.image, post.imageFileId)} />
      <span className={styles.caption}>{post.caption}</span>
      <span className={styles.open}>View post <ArrowRightOutlined /></span>
    </Link>
  );
};

export default SharedPostCard;
