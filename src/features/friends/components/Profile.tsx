import { CameraOutlined } from "@ant-design/icons";
import { Button, Modal } from "antd";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import type { AppError } from "../../../api/api.types";
import { normalizeApiError } from "../../../api/errors";
import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
import AvatarEditor from "../../avatar/components/AvatarEditor";
import { StoryPagination } from "../../stories/components/StoryList";
import Story from "../../stories/components/Story";
import { getStoryImageUrl } from "../../stories/images";
import { fetchStories } from "../../stories/storiesSlice";
import { fetchProfileRequest } from "../friendsApi";
import { selectRelationship } from "../friendsSlice";
import type { Profile as ProfileModel, Relationship } from "../friends.types";
import FriendButton from "./FriendButton";
import styles from "./Profile.module.css";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; profile: ProfileModel }
  | { status: "failed"; error: AppError };

const Profile = () => {
  const { userId = "" } = useParams();
  return <UserProfile key={userId} userId={userId} />;
};

const UserProfile = ({ userId }: { userId: string }) => {
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);
  const dispatch = useAppDispatch();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [openStoryId, setOpenStoryId] = useState<string | null>(null);
  const stories = useAppSelector((root) => root.stories);
  const listsLoaded = useAppSelector((root) => root.friends.status === "succeeded");
  const listRelationship = useAppSelector((root) => selectRelationship(root, userId));
  const viewer = useAppSelector((root) => root.auth.user);

  useEffect(() => {
    const controller = new AbortController();
    fetchProfileRequest(userId, controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) setState({ status: "ready", profile });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: "failed", error: normalizeApiError(error) });
      });
    return () => controller.abort();
  }, [userId, revision]);

  useEffect(() => {
    if (state.status === "ready") void dispatch(fetchStories({ userId: state.profile.id }));
  }, [dispatch, state]);

  if (state.status === "loading") {
    return (
      <div className={styles.page} aria-busy="true">
        <div className={styles.header}>
          <div className={styles.skeletonAvatar} />
          <div className={styles.skeletonLine} />
        </div>
      </div>
    );
  }

  if (state.status === "failed") {
    const missing = state.error.status === 404 || state.error.status === 400;
    return (
      <div className={styles.page}>
        <div className={styles.empty} role="alert">
          <h1 className={styles.emptyTitle}>
            {missing ? "This user doesn't exist" : "Couldn't load this profile"}
          </h1>
          <p className={styles.emptyText}>
            {missing ? "The link may be broken, or the account was removed." : state.error.message}
          </p>
          {missing ? (
            <Link to="/friends?tab=search">
              <Button type="primary">Find people</Button>
            </Link>
          ) : (
            <Button type="primary" onClick={refresh}>
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  const { profile } = state;
  // The profile response is the only source for "blocked" and "self". The
  // polled friend lists are fresher for everything else, such as a request
  // the other person accepted after this page loaded.
  const relationship: Relationship =
    profile.relationship === "blocked" || profile.relationship === "self" || !listsLoaded
      ? profile.relationship
      : listRelationship;
  const posts = stories.items.filter((story) => story.userId === profile.id);
  const total = stories.total ?? posts.length;
  const openStory = posts.find((story) => story._id === openStoryId);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        {relationship === "self" && viewer?._id === profile.id ? (
          // Read from the session so a change shows without reloading the profile.
          <AvatarEditor username={viewer.username} avatar={viewer.avatar} size={88} />
        ) : (
          <UserAvatar username={profile.username} src={profile.avatar} size={88} ring />
        )}
        <div className={styles.identity}>
          <h1 className={styles.username}>{profile.username}</h1>
          <p className={styles.meta}>
            <strong>{total}</strong> {total === 1 ? "post" : "posts"}
          </p>
          <FriendButton
            userId={profile.id}
            username={profile.username}
            relationship={relationship}
            showMore
            onChanged={refresh}
          />
        </div>
      </header>

      <section aria-label={`Posts by ${profile.username}`}>
        {posts.length ? (
          <ul className={styles.grid}>
            {posts.map((story) => (
              <li key={story._id}>
                <button
                  type="button"
                  className={styles.tile}
                  onClick={() => setOpenStoryId(story._id)}
                  aria-label={story.caption ? `Open post: ${story.caption}` : "Open post"}
                >
                  <img
                    src={getStoryImageUrl(story.image, story.imageFileId)}
                    alt=""
                    loading="lazy"
                  />
                </button>
              </li>
            ))}
          </ul>
        ) : stories.error || stories.nextCursor ? null : stories.status === "loading" || stories.status === "idle" ? (
          <div className={styles.gridSkeleton} aria-busy="true" />
        ) : (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <CameraOutlined />
            </span>
            <p className={styles.emptyText}>
              {relationship === "self" ? "Share your first moment." : "No posts yet."}
            </p>
          </div>
        )}
        <StoryPagination />
      </section>

      <Modal
        open={Boolean(openStory)}
        onCancel={() => setOpenStoryId(null)}
        footer={null}
        width={520}
        destroyOnClose
        title={null}
        className={styles.storyModal}
      >
        {openStory ? <Story {...openStory} /> : null}
      </Modal>
    </div>
  );
};

export default Profile;
