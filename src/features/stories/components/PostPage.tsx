import { Button } from "antd";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import { fetchStory, selectStoryById } from "../storiesSlice";
import styles from "./PostPage.module.css";
import Story from "./Story";
import { SkeletonPost } from "./StoryList";

// A single post at /p/:storyId, the link the share button hands out. It is
// public, like the feed, so the link opens without signing in.
const PostPage = () => {
  const { storyId = "" } = useParams();
  return <Post key={storyId} storyId={storyId} />;
};

const Post = ({ storyId }: { storyId: string }) => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const story = useAppSelector((state) => selectStoryById(state, storyId));
  const current = useAppSelector((state) => state.stories.current);
  // Until this page's request starts, the state may describe another post.
  const status = current.id === storyId ? current.status : "loading";
  const error = current.id === storyId ? current.error : null;

  useEffect(() => {
    const request = dispatch(fetchStory(storyId));
    return () => request.abort();
  }, [dispatch, storyId, revision]);

  // 400 is an id that can't exist; a feed copy of a deleted post is stale.
  const missing =
    (status === "failed" && (error?.status === 404 || error?.status === 400)) ||
    (status === "succeeded" && !story);

  if (missing) {
    return (
      <div className={styles.page}>
        <div className={styles.empty} role="alert">
          <h1 className={styles.emptyTitle}>This post isn&apos;t available</h1>
          <p className={styles.emptyText}>
            The link may be broken, or the post was deleted.
          </p>
          <Link to="/">
            <Button type="primary">Back to feed</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (story) {
    return (
      <div className={styles.page}>
        <Story {...story} targetComment={query.get("comment") ?? undefined} onDeleted={() => navigate("/", { replace: true })} />
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className={styles.page}>
        <div className={styles.empty} role="alert">
          <h1 className={styles.emptyTitle}>Couldn&apos;t load this post</h1>
          <p className={styles.emptyText}>
            {error?.message ?? "Something went wrong. Please try again."}
          </p>
          <Button type="primary" onClick={() => setRevision((value) => value + 1)}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page} aria-busy="true" aria-label="Loading post">
      <SkeletonPost />
    </div>
  );
};

export default PostPage;
