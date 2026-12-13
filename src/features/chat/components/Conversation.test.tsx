// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { loadedFriends, renderWithStore, stubMatchMedia } from "../../../test/renderWithStore";
import { fetchMessagesRequest, sendMessageRequest } from "../chatApi";
import { PEER, chatMessage } from "../chatTestData";
import Conversation from "./Conversation";

vi.mock("../chatApi", async (load) => ({
  ...(await load<typeof import("../chatApi")>()),
  fetchMessagesRequest: vi.fn(),
  markReadRequest: vi.fn(),
  sendMessageRequest: vi.fn(),
}));
vi.mock("../../friends/friendsApi", () => ({ fetchProfileRequest: vi.fn(() => new Promise(() => {})) }));

beforeAll(stubMatchMedia);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// The shared test viewer's id is "me".
const id = `me:${PEER}`;
const at = (sequence: number) => chatMessage(sequence, { conversation: id });

const renderThread = (conversationId = id) =>
  renderWithStore(
    <Routes>
      <Route path="/messages/:conversationId" element={<Conversation />} />
    </Routes>,
    {
      path: `/messages/${encodeURIComponent(conversationId)}`,
      friends: loadedFriends({ friends: [{ id: PEER, username: "Peer" }] }),
    },
  );

const messageTexts = () =>
  screen
    .getAllByRole("listitem")
    // The bubble is the row's first element; the time follows it.
    .map((item) => item.firstElementChild?.textContent ?? "")
    .filter((text) => text.startsWith("message") || text.startsWith("hello"));

describe("Conversation", () => {
  it("loads earlier messages above the current ones in order", async () => {
    vi.mocked(fetchMessagesRequest).mockImplementation(async (_id, page = {}) => {
      if (page.before) return Array.from({ length: 30 }, (_, index) => at(index + 1));
      if (page.after) return [];
      return Array.from({ length: 30 }, (_, index) => at(index + 31));
    });
    renderThread();
    fireEvent.click(await screen.findByRole("button", { name: "Load earlier messages" }));
    await screen.findByText(/This is the start of your conversation with Peer/);
    const texts = messageTexts();
    expect(texts).toHaveLength(60);
    expect(texts[0]).toBe("message 1");
    expect(texts[59]).toBe("message 60");
  });

  it("keeps a failed message and resends it with the same id", async () => {
    vi.mocked(fetchMessagesRequest).mockResolvedValue([]);
    vi.mocked(sendMessageRequest).mockRejectedValueOnce({ message: "timeout of 15000ms exceeded" });
    renderThread();
    const input = await screen.findByRole("textbox", { name: "Message" });
    await waitFor(() => expect(input).toBeEnabled());
    fireEvent.change(input, { target: { value: "hello" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByText("Not sent. Check your connection and retry.")).toBeInTheDocument();
    vi.mocked(sendMessageRequest).mockImplementationOnce(async (_id, body) =>
      chatMessage(1, { conversation: id, sender: "me", ...body }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());

    const [first, second] = vi.mocked(sendMessageRequest).mock.calls;
    expect(second[1]).toEqual(first[1]);
    expect(screen.getAllByText("hello")).toHaveLength(1);
  });

  it("closes the conversation when the friendship is gone", async () => {
    vi.mocked(fetchMessagesRequest).mockRejectedValue({ message: "Conversation unavailable.", status: 404 });
    renderThread();
    expect(await screen.findByText("You can't message this person")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeDisabled();
  });

  it("does not request a conversation the viewer is not part of", () => {
    renderThread(`${"c".repeat(24)}:${PEER}`);
    expect(screen.getByText("Conversation not found")).toBeInTheDocument();
    expect(fetchMessagesRequest).not.toHaveBeenCalled();
  });
});

describe("Conversation history", () => {
  it("stops loading earlier messages on scroll after a failure", async () => {
    // Only the history loader watches with a top margin.
    const observed: IntersectionObserverCallback[] = [];
    let live = 0;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          this.watching = Boolean(options?.rootMargin);
          if (this.watching) {
            observed.push(callback);
            live += 1;
          }
        }
        watching: boolean;
        observe = () => undefined;
        disconnect = () => {
          if (this.watching) live -= 1;
          this.watching = false;
        };
      },
    );
    const enterView = () =>
      observed.at(-1)!(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    vi.mocked(fetchMessagesRequest).mockImplementation(async (_id, page = {}) => {
      if (page.before) throw { message: "Network Error" };
      if (page.after) return [];
      return Array.from({ length: 30 }, (_, index) => at(index + 31));
    });
    renderThread();
    await screen.findByRole("button", { name: "Load earlier messages" });
    await waitFor(() => expect(observed.length).toBeGreaterThan(0));
    enterView();
    expect(await screen.findByText("Couldn't load earlier messages.")).toBeInTheDocument();
    const before = () =>
      vi.mocked(fetchMessagesRequest).mock.calls.filter(([, page]) => page?.before).length;
    expect(before()).toBe(1);
    // The failed state removes the scroll trigger, so nothing retries by itself.
    expect(live).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Load earlier messages" }));
    await waitFor(() => expect(before()).toBe(2));
    vi.unstubAllGlobals();
  });
});

it("links available post cards and replaces deleted ones without losing text messages", async () => {
  vi.mocked(fetchMessagesRequest).mockResolvedValue([
    at(1),
    { ...at(2), type: "post", storyId: "story-id", post: {
      image: "photo.jpg", username: "Maya", caption: "On the coast",
    } },
    { ...at(3), type: "post", storyId: "removed", post: null },
  ]);
  renderThread();
  expect(await screen.findByText("On the coast")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /View post by Maya/ })).toHaveAttribute("href", "/p/story-id");
  expect(screen.getByText("Post unavailable").closest("a")).toBeNull();
  expect(screen.getByText("message 1")).toBeInTheDocument();
});
