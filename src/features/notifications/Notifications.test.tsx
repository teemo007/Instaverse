// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { apiClient } from "../../api/client";
import { sessionExpired } from "../auth/authSlice";
import Notifications from "./Notifications";
import { fetchNotifications, fetchUnread, markRead, notificationsReducer, type Activity } from "./notificationsSlice";

vi.mock("../../api/client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const like: Activity = {
  id: "notice", kind: "like", actor: { _id: "a", username: "Alice" }, storyId: "post",
  count: 3, occurredAt: new Date().toISOString(), unread: true,
};
const page = { items: [like], unreadCount: 1, nextCursor: null };

function Target() {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
}

function show() {
  const store = configureStore({ reducer: { notifications: notificationsReducer } });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/notifications"]}>
        <Routes>
          <Route path="/notifications" element={<Notifications />} />
          <Route path="*" element={<Target />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return store;
}

it.each([
  [like, /and 2 others liked/, "/p/post"],
  [{ ...like, kind: "reply", commentId: "reply" }, /replied/, "/p/post?comment=reply"],
  [{ ...like, kind: "accepted" }, /accepted/, "/users/a"],
] as const)("marks one row read and opens its target %o", async (item, label, path) => {
  vi.mocked(apiClient.get).mockResolvedValue({ data: { ...page, items: [item] } });
  vi.mocked(apiClient.post).mockResolvedValue({ data: { unreadCount: 0 } });
  const store = show();
  fireEvent.click(await screen.findByRole("button", { name: label }));
  expect(await screen.findByText(path)).toBeInTheDocument();
  expect(apiClient.post).toHaveBeenCalledWith("/notifications/notice/read", {});
  expect(store.getState().notifications.unreadCount).toBe(0);
});

it("retries pagination without dropping the first row and marks all read", async () => {
  vi.mocked(apiClient.get)
    .mockResolvedValueOnce({ data: { ...page, nextCursor: "cursor" } })
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ data: { ...page, unreadCount: 2,
      items: [{ ...like, kind: "comment", id: "second" }] } });
  vi.mocked(apiClient.post).mockResolvedValue({ data: { unreadCount: 0 } });
  show();
  fireEvent.click(await screen.findByText("Load more"));
  fireEvent.click(await screen.findByText("Try again"));
  expect(await screen.findByText("2 unread")).toBeInTheDocument();
  expect(apiClient.get).toHaveBeenLastCalledWith("/notifications",
    expect.objectContaining({ params: { before: "cursor" } }));
  expect(screen.getAllByLabelText("Unread")).toHaveLength(2);
  fireEvent.click(screen.getByText("Mark all as read"));
  expect(await screen.findByText("0 unread")).toBeInTheDocument();
  expect(apiClient.post).toHaveBeenCalledWith("/notifications/read-all", {});
  expect(screen.queryByLabelText("Unread")).toBeNull();
});

it("recovers from initial failure to an empty page", async () => {
  vi.mocked(apiClient.get).mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ data: { items: [], nextCursor: null, unreadCount: 0 } });
  show();
  fireEvent.click(await screen.findByText("Try again"));
  expect(await screen.findByText("No notifications yet")).toBeInTheDocument();
});

it("ignores stale badge responses and late pages after session expiry", () => {
  const store = configureStore({ reducer: { notifications: notificationsReducer } });
  store.dispatch(fetchUnread.pending("old", undefined));
  store.dispatch(markRead.pending("write", undefined));
  store.dispatch(markRead.fulfilled({ unreadCount: 0 }, "write", undefined));
  store.dispatch(fetchUnread.fulfilled({ unreadCount: 7 }, "old", undefined));
  expect(store.getState().notifications.unreadCount).toBe(0);
  store.dispatch(fetchNotifications.pending("page", undefined));
  store.dispatch(sessionExpired());
  store.dispatch(fetchNotifications.fulfilled(page, "page", undefined));
  expect(store.getState().notifications.items).toEqual([]);
});
