import { SearchOutlined, TeamOutlined } from "@ant-design/icons";
import { Alert, Badge, Button, Input, Segmented, Spin } from "antd";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import type { AppError } from "../../../api/api.types";
import { normalizeApiError } from "../../../api/errors";
import { useAppDispatch, useAppSelector } from "../../../app/hooks";
import UserAvatar from "../../../components/ui/UserAvatar";
import { searchUsersRequest } from "../friendsApi";
import { fetchFriendships, selectRelationship } from "../friendsSlice";
import type { PublicUser, Relationship } from "../friends.types";
import FriendButton from "./FriendButton";
import styles from "./Friends.module.css";

type Tab = "friends" | "requests" | "search";
const TABS: Tab[] = ["friends", "requests", "search"];
export const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_MAX_LENGTH = 50;

const UserRow = ({ user, relationship }: { user: PublicUser; relationship: Relationship }) => (
  <li className={styles.row}>
    <Link to={`/users/${user.id}`} className={styles.person}>
      <UserAvatar username={user.username} src={user.avatar} size={44} />
      <span className={styles.name}>{user.username}</span>
    </Link>
    <FriendButton
      userId={user.id}
      username={user.username}
      relationship={relationship}
      size="small"
    />
  </li>
);

// Search results carry no relationship, so each row reads it from the lists.
const SearchRow = ({ user }: { user: PublicUser }) => {
  const relationship = useAppSelector((state) => selectRelationship(state, user.id));
  return <UserRow user={user} relationship={relationship} />;
};

const Empty = ({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) => (
  <div className={styles.empty}>
    <span className={styles.emptyIcon}>{icon}</span>
    <p className={styles.emptyTitle}>{title}</p>
    {children}
  </div>
);

const ListsGate = ({ children }: { children: ReactNode }) => {
  const dispatch = useAppDispatch();
  const { status, error } = useAppSelector((state) => state.friends);
  if (status === "idle" || status === "loading") {
    return (
      <div className={styles.center}>
        <Spin />
      </div>
    );
  }
  if (status === "failed") {
    return (
      <Alert
        type="error"
        showIcon
        message="Couldn't load your friends"
        description={error?.message}
        action={
          <Button size="small" onClick={() => void dispatch(fetchFriendships())}>
            Retry
          </Button>
        }
      />
    );
  }
  return <>{children}</>;
};

const FriendsTab = ({ onFind }: { onFind: () => void }) => {
  const friends = useAppSelector((state) => state.friends.friends);
  return (
    <ListsGate>
      {friends.length ? (
        <ul className={styles.list}>
          {friends.map((user) => (
            <UserRow key={user.id} user={user} relationship="friends" />
          ))}
        </ul>
      ) : (
        <Empty icon={<TeamOutlined />} title="No friends yet">
          <Button type="primary" onClick={onFind}>
            Find people
          </Button>
        </Empty>
      )}
    </ListsGate>
  );
};

const RequestsTab = () => {
  const { incoming, outgoing } = useAppSelector((state) => state.friends);
  return (
    <ListsGate>
      <section className={styles.section} aria-labelledby="received-heading">
        <h2 id="received-heading" className={styles.sectionTitle}>
          Received
        </h2>
        {incoming.length ? (
          <ul className={styles.list}>
            {incoming.map((user) => (
              <UserRow key={user.id} user={user} relationship="incoming" />
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>No pending requests.</p>
        )}
      </section>
      <section className={styles.section} aria-labelledby="sent-heading">
        <h2 id="sent-heading" className={styles.sectionTitle}>
          Sent
        </h2>
        {outgoing.length ? (
          <ul className={styles.list}>
            {outgoing.map((user) => (
              <UserRow key={user.id} user={user} relationship="outgoing" />
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>You haven&apos;t sent any requests.</p>
        )}
      </section>
    </ListsGate>
  );
};

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; query: string; results: PublicUser[] }
  | { status: "failed"; error: AppError };

const SearchTab = () => {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<SearchState>({ status: "idle" });
  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) {
      setSearch({ status: "idle" });
      return undefined;
    }
    const controller = new AbortController();
    setSearch({ status: "loading" });
    const timer = setTimeout(() => {
      searchUsersRequest(trimmed, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) setSearch({ status: "done", query: trimmed, results });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setSearch({ status: "failed", error: normalizeApiError(error) });
          }
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  return (
    <div>
      <Input
        size="large"
        allowClear
        autoFocus
        placeholder="Search by username"
        prefix={<SearchOutlined />}
        maxLength={SEARCH_MAX_LENGTH}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search by username"
      />
      <div className={styles.results} aria-live="polite">
        {search.status === "loading" ? (
          <div className={styles.center}>
            <Spin />
          </div>
        ) : search.status === "failed" ? (
          <p className={styles.muted} role="alert">
            {search.error.status === 429
              ? "You're searching too fast. Try again in a minute."
              : search.error.message}
          </p>
        ) : search.status === "done" ? (
          search.results.length ? (
            <ul className={styles.list}>
              {search.results.map((user) => (
                <SearchRow key={user.id} user={user} />
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>No users start with &ldquo;{search.query}&rdquo;.</p>
          )
        ) : (
          <p className={styles.muted}>Find people by the start of their username.</p>
        )}
      </div>
    </div>
  );
};

const Friends = () => {
  const [params, setParams] = useSearchParams();
  const incomingCount = useAppSelector((state) => state.friends.incoming.length);
  const requested = params.get("tab") as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : "friends";
  const selectTab = (next: Tab) => setParams(next === "friends" ? {} : { tab: next }, { replace: true });

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Friends</h1>
      <Segmented<Tab>
        block
        className={styles.tabs}
        value={tab}
        onChange={selectTab}
        options={[
          { value: "friends", label: "Friends" },
          {
            value: "requests",
            label: (
              <span className={styles.tabLabel}>
                Requests
                <Badge count={incomingCount} size="small" overflowCount={99} />
              </span>
            ),
          },
          { value: "search", label: "Search" },
        ]}
      />
      {tab === "friends" ? <FriendsTab onFind={() => selectTab("search")} /> : null}
      {tab === "requests" ? <RequestsTab /> : null}
      {tab === "search" ? <SearchTab /> : null}
    </div>
  );
};

export default Friends;
