// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { loadedFriends, renderWithStore, stubMatchMedia } from "../../../test/renderWithStore";
import { fetchMessagesRequest, markReadRequest } from "../chatApi";
import { chatMessage, PEER } from "../chatTestData";
import Conversation from "./Conversation";

vi.mock("../chatApi", async (load) => ({
  ...await load<typeof import("../chatApi")>(),
  fetchMessagesRequest: vi.fn(),
  markReadRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("acknowledges only incoming messages that enter the visible thread", async () => {
  stubMatchMedia();
  const callbacks = new Map<Element, IntersectionObserverCallback>();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private readonly callback: IntersectionObserverCallback) {}
    observe = (element: Element) => { callbacks.set(element, this.callback); };
    disconnect = () => {
      for (const [element, callback] of callbacks) {
        if (callback === this.callback) callbacks.delete(element);
      }
    };
  });
  const id = "me:" + PEER;
  vi.mocked(fetchMessagesRequest).mockResolvedValue([1, 2, 3].map(n => chatMessage(n, { conversation: id })));
  vi.mocked(markReadRequest).mockResolvedValue(undefined);
  const visibility = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  renderWithStore(
    <Routes><Route path="/messages/:conversationId" element={<Conversation />} /></Routes>,
    { path: "/messages/" + id, friends: loadedFriends({ friends: [{ id: PEER, username: "Peer" }] }) },
  );
  const item = (await screen.findByText("message 2")).closest("li")!;
  await waitFor(() => expect(callbacks.has(item)).toBe(true));
  const enterView = () => act(() => callbacks.get(item)!([
    { target: item, isIntersecting: true, intersectionRect: { height: 20 } } as unknown as IntersectionObserverEntry,
  ], {} as IntersectionObserver));
  expect(markReadRequest).not.toHaveBeenCalled();
  visibility.mockReturnValue(true);
  enterView();
  expect(markReadRequest).not.toHaveBeenCalled();
  visibility.mockReturnValue(false);
  enterView();
  await waitFor(() => expect(vi.mocked(markReadRequest).mock.calls.map(call => call[1])).toEqual([2]));
});
