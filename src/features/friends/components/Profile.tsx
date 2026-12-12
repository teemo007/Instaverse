import { CameraOutlined } from "@ant-design/icons";
import { Button, Modal } from "antd";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import type { AppError } from "../../../api/api.types";
import { normalizeApiError } from "../../../api/errors";
import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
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
  const dispatch = useAppDispatch();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [openStoryId, setOpenStoryId] = useState<string | null>(null);
  const stories = useAppSelector((root) => root.stories);
  const listsLoaded = useAppSelector((root) => root.friends.status === "succeeded");
  const listRelationship = useAppSelector((root) => selectRelationship(root, userId));

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const profile = await fetchProfileRequest(userId);
      if (!signal?.aborted) setState({ status: "ready", profile });
    } catch (error) {
      if (!signal?.aborted) setState({ status: "failed", error: normalizeApiError(error) });
    }
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    setOpenStoryId(null);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (stories.status === "idle") void dispatch(fetchStories());
  }, [dispatch, stories.status]);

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
            <Button type="primary" onClick={() => void load()}>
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
  const openStory = posts.find((story) => story._id === openStoryId);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <UserAvatar username={profile.username} size={88} ring />
        <div className={styles.identity}>
          <h1 className={styles.username}>{profile.username}</h1>
          <p className={styles.meta}>
            <strong>{posts.length}</strong> {posts.length === 1 ? "post" : "posts"}
          </p>
          <FriendButton
            userId={profile.id}
            username={profile.username}
            relationship={relationship}
            showMore
            onChanged={() => void load()}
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
        ) : stories.status === "loading" || stories.status === "idle" ? (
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
