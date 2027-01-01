import {
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  HeartFilled,
  HeartOutlined,
  MessageOutlined,
  SendOutlined,
} from "@ant-design/icons";
import { Dropdown, Modal, message } from "antd";
import moment from "moment";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
import type { AuthRouteState } from "../../auth/components/AuthForm.types";
import { fetchComments } from "../../comments/commentsSlice";
import CommentsModal from "../../comments/components/Comment";
import { useComposer } from "../composer/composerContext";
import { parseTags, shortTime } from "../format";
import { getStoryImageUrl } from "../images";
import { copyLink, postPath, postUrl, sharePost } from "../share";
import { deleteStory, likeStory } from "../storiesSlice";
import type { Story as StoryModel } from "../story.types";
import SharePostModal from "./SharePostModal";
import styles from "./Story.module.css";

const LONG_CAPTION = 125;

const clampRatio = (width?: number, height?: number): number | null =>
  width && height ? Math.min(Math.max(width / height, 0.8), 1.91) : null;

type StoryProps = StoryModel & {
  // Called after the owner deletes the post, e.g. to leave its own page.
  targetComment?: string;
  onDeleted?: () => void;
};

const Story = ({ onDeleted, targetComment, ...story }: StoryProps) => {
  const {
    caption,
    commentCount,
    image,
    imageFileId,
    imageWidth,
    imageHeight,
    likes,
    username,
    userId,
    avatar,
    tags,
    postDate,
    _id,
  } = story;
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { openEdit } = useComposer();
  const [modal, modalContext] = Modal.useModal();
  const user = useAppSelector((state) => state.auth.user);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [popKey, setPopKey] = useState(0);
  const [ratio, setRatio] = useState<number | null>(
    clampRatio(imageWidth, imageHeight),
  );
  const liking = useRef(false);
  const sharing = useRef(false);
  const [shareViewer, setShareViewer] = useState<string | null>(null);

  const isLiked = user ? likes.includes(user._id) : false;
  const isOwner = user?._id === userId;
  const tagList = parseTags(tags);
  const isLongCaption =
    caption.length > LONG_CAPTION || caption.split("\n").length > 2;

  useEffect(() => {
    if (!user) {
      setCommentsOpen(false);
      setShareViewer(null);
    }
  }, [user]);

  // Come back to this page (a shared post, say) after signing in.
  const goToSignIn = (): void => {
    const state: AuthRouteState = {
      mode: "signIn",
      from: location.pathname + location.search,
    };
    navigate("/authForm", { state });
  };

  const toggleLike = async (): Promise<void> => {
    if (!user) {
      goToSignIn();
      return;
    }
    if (liking.current) return;
    liking.current = true;
    if (!isLiked) setPopKey((key) => key + 1);
    try {
      await dispatch(likeStory(_id)).unwrap();
    } catch {
      void message.error("Couldn't update like. Please try again.");
    } finally {
      liking.current = false;
    }
  };

  const handleDoubleClick = (): void => {
    if (!user) {
      goToSignIn();
      return;
    }
    setBurstKey((key) => key + 1);
    if (!isLiked) void toggleLike();
  };

  const openComments = (): void => {
    if (!user) {
      goToSignIn();
      return;
    }
    void dispatch(fetchComments(_id));
    setCommentsOpen(true);
  };

  const viewerId = user?._id;
  useEffect(() => {
    if (!targetComment || !viewerId) return;
    void dispatch(fetchComments(_id));
    setCommentsOpen(true);
  }, [dispatch, _id, targetComment, viewerId]);

  const confirmDelete = (): void => {
    void modal.confirm({
      title: "Delete post?",
      content: "Are you sure you want to delete this post? This can't be undone.",
      okText: "Delete",
      okButtonProps: { danger: true },
      cancelText: "Cancel",
      centered: true,
      onOk: async () => {
        try {
          await dispatch(deleteStory(_id)).unwrap();
          void message.success("Post deleted.");
          onDeleted?.();
        } catch {
          void message.error("Unable to delete post.");
        }
      },
    });
  };

  const share = async (copyOnly = false): Promise<void> => {
    if (sharing.current) return;
    sharing.current = true;
    try {
      const outcome = copyOnly ? await copyLink(postUrl(_id)) : await sharePost(_id, username);
      if (outcome === "copied") void message.success("Link copied");
      if (outcome === "failed") void message.error("Couldn't copy the link.");
    } finally {
      sharing.current = false;
    }
  };

  return (
    <article className={styles.post} aria-label={`Post by ${username}`}>
      {modalContext}
      <header className={styles.header}>
        <Link to={`/users/${userId}`} className={styles.avatarLink} aria-hidden="true" tabIndex={-1}>
          <UserAvatar username={username} src={avatar} size={32} ring />
        </Link>
        <div className={styles.author}>
          <Link to={`/users/${userId}`} className={styles.username}>{username}</Link>
          <span className={styles.dot}>•</span>
          <Link to={postPath(_id)} className={styles.timeLink}>
            <time
              className={styles.time}
              dateTime={postDate}
              title={moment(postDate).format("LLL")}
            >
              {shortTime(postDate)}
            </time>
          </Link>
        </div>
        {isOwner ? (
          <Dropdown
            trigger={["click"]}
            placement="bottomRight"
            menu={{
              items: [
                {
                  key: "edit",
                  label: "Edit",
                  icon: <EditOutlined />,
                  onClick: () => openEdit(_id),
                },
                {
                  key: "delete",
                  label: "Delete",
                  icon: <DeleteOutlined />,
                  danger: true,
                  onClick: confirmDelete,
                },
              ],
            }}
          >
            <button type="button" className={styles.more} aria-label="More options">
              <EllipsisOutlined />
            </button>
          </Dropdown>
        ) : null}
      </header>

      <div
        className={styles.media}
        style={ratio ? { aspectRatio: String(ratio) } : undefined}
        onDoubleClick={handleDoubleClick}
      >
        <img
          className={`${styles.image} ${ratio ? styles.imageFill : ""}`}
          src={getStoryImageUrl(image, imageFileId)}
          alt={caption}
          loading="lazy"
          draggable={false}
          onLoad={(event) => {
            if (ratio) return;
            const { naturalWidth, naturalHeight } = event.currentTarget;
            setRatio(clampRatio(naturalWidth, naturalHeight));
          }}
        />
        {burstKey > 0 ? (
          <HeartFilled key={burstKey} className={styles.burst} aria-hidden="true" />
        ) : null}
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.action} ${isLiked ? styles.liked : ""}`}
          aria-label={isLiked ? "Unlike" : "Like"}
          aria-pressed={isLiked}
          onClick={() => void toggleLike()}
        >
          <span key={popKey} className={popKey ? styles.pop : undefined}>
            {isLiked ? <HeartFilled /> : <HeartOutlined />}
          </span>
        </button>
        <button
          type="button"
          className={styles.action}
          aria-label="Comment"
          onClick={openComments}
        >
          <MessageOutlined style={{ transform: "scaleX(-1)" }} />
        </button>
        <button
          type="button"
          className={styles.action}
          aria-label="Share"
          onClick={() => user ? setShareViewer(user._id) : void share()}
        >
          <SendOutlined className={styles.shareIcon} />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.likes}>
          {likes.length.toLocaleString()} {likes.length === 1 ? "like" : "likes"}
        </div>

        <div>
          <p
            className={`${styles.caption} ${
              isLongCaption && !captionExpanded ? styles.captionClamped : ""
            }`}
          >
            <span className={styles.captionUser}>{username}</span>
            {caption}
          </p>
          {isLongCaption && !captionExpanded ? (
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setCaptionExpanded(true)}
            >
              more
            </button>
          ) : null}
        </div>

        {tagList.length ? (
          <div className={styles.tags}>
            {tagList.map((tag, index) => (
              <span key={`${tag}-${index}`} className={styles.tag}>
                #{tag}
              </span>
            ))}
          </div>
        ) : null}

        {user ? (
          <button type="button" className={styles.textButton} onClick={openComments}>
            {commentCount > 0
              ? `View ${commentCount === 1 ? "1 comment" : `all ${commentCount} comments`}`
              : "Add a comment…"}
          </button>
        ) : null}
      </div>

      {user && shareViewer === user._id ? (
        <SharePostModal
          key={_id}
          storyId={_id}
          onClose={() => setShareViewer(null)}
          onExternal={share}
        />
      ) : null}
      {user ? (
        <CommentsModal
          targetComment={targetComment}
          open={commentsOpen}
          onClose={() => setCommentsOpen(false)}
          story={story}
        />
      ) : null}
    </article>
  );
};

export default Story;
