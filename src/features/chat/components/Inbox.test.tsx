// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { loadedFriends, renderWithStore, stubMatchMedia } from "../../../test/renderWithStore";
import { openConversationRequest } from "../chatApi";
import type { ChatState } from "../chatSlice";
import Inbox from "./Inbox";

vi.mock("../chatApi", async (load) => ({
  ...(await load<typeof import("../chatApi")>()),
  openConversationRequest: vi.fn(),
}));

beforeAll(stubMatchMedia);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const ann = "a".repeat(24);
const bo = "b".repeat(24);
const cy = "c".repeat(24);

const chat = (inbox: ChatState["inbox"]): ChatState => ({
  inbox,
  inboxStatus: "succeeded",
  inboxError: null,
  inboxRequestId: null,
  threads: {},
});

const friends = loadedFriends({
  friends: [
    { id: ann, username: "Ann" },
    { id: bo, username: "Bo" },
    { id: cy, username: "Cy" },
  ],
});

const renderInbox = (inbox: ChatState["inbox"]) =>
  renderWithStore(
    <Routes>
      <Route path="/messages" element={<Inbox />} />
      <Route path="/messages/:conversationId" element={<div>Thread page</div>} />
    </Routes>,
    { path: "/messages", friends, chat: chat(inbox) },
  );

describe("Inbox", () => {
  it("lists conversations newest first with unread counts and previews", () => {
    renderInbox([
      { id: `me:${ann}`, peerId: ann, lastMessage: null, unreadCount: 0 },
      {
        id: `me:${bo}`,
        peerId: bo,
        lastMessage: { sequence: 2, sender: "me", text: "see you", createdAt: "2026-12-10T10:00:00Z" },
        unreadCount: 0,
      },
      {
        id: `me:${cy}`,
        peerId: cy,
        lastMessage: { sequence: 5, sender: cy, text: "hey", createdAt: "2026-12-11T10:00:00Z" },
        unreadCount: 2,
      },
    ]);
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Cy, 2 unread messages",
      "Bo",
      "Ann",
    ]);
    expect(links[0]).toHaveAttribute("href", `/messages/${encodeURIComponent(`me:${cy}`)}`);
    expect(within(links[1]).getByText("You: see you")).toBeInTheDocument();
    expect(within(links[2]).getByText("No messages yet")).toBeInTheDocument();
  });

  it("starts a conversation with a friend from the picker", async () => {
    vi.mocked(openConversationRequest).mockResolvedValue(`me:${bo}`);
    renderInbox([]);
    fireEvent.click(screen.getAllByRole("button", { name: "New message" })[0]);
    fireEvent.change(await screen.findByRole("textbox", { name: "Search friends" }), {
      target: { value: "b" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Bo" }));
    expect(await screen.findByText("Thread page")).toBeInTheDocument();
    expect(vi.mocked(openConversationRequest).mock.calls[0][0]).toBe(bo);
  });
});
