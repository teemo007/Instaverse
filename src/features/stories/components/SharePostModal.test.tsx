// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { loadedFriends, renderWithStore, stubMatchMedia } from "../../../test/renderWithStore";
import { openConversationRequest, sendMessageRequest } from "../../chat/chatApi";
import { chatReducer } from "../../chat/chatSlice";
import { chatMessage, summary } from "../../chat/chatTestData";
import SharePostModal from "./SharePostModal";

vi.mock("../../chat/chatApi", async load => ({
  ...await load<typeof import("../../chat/chatApi")>(),
  openConversationRequest: vi.fn(),
  sendMessageRequest: vi.fn(),
}));

beforeAll(stubMatchMedia);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("orders by recent chat, filters friends and retries only the failed recipient with the same ID", async () => {
  const friends = loadedFriends({ friends: [{ id: "a", username: "Alice" }, { id: "b", username: "Bob" }] });
  const chat = chatReducer(undefined, { type: "init" });
  const inbox = [summary({ id: "me:b", peerId: "b", lastMessage: chatMessage(1) })];
  vi.mocked(openConversationRequest).mockImplementation(async peer => "me:" + peer);
  vi.mocked(sendMessageRequest).mockRejectedValueOnce({ message: "Lost response" })
    .mockImplementation(async (id, body) => chatMessage(2, {
      ...body, sender: "me", conversation: id, text: "Shared a post",
    }));
  const store = renderWithStore(
    <SharePostModal storyId="story" onClose={vi.fn()} onExternal={vi.fn()} />,
    { friends, chat: { ...chat, inbox } },
  );
  const buttons = await screen.findAllByRole("button", { name: /^Send to/ });
  expect(buttons[0]).toHaveAccessibleName("Send to Bob");
  fireEvent.click(buttons[0]);
  await screen.findByRole("button", { name: "Retry Bob" });
  const input = screen.getByRole("textbox", { name: "Search friends" });
  fireEvent.change(input, { target: { value: "ali" } });
  expect(screen.queryByText("Bob")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Send to Alice" }));
  expect(await screen.findByRole("button", { name: "Sent to Alice" })).toBeDisabled();
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Retry Bob" }));
  await waitFor(() => expect(screen.getAllByText("Sent")).toHaveLength(2));
  const [first, other, retry] = vi.mocked(sendMessageRequest).mock.calls;
  expect(first[1]).toEqual({ type: "post", storyId: "story", clientMessageId: expect.any(String) });
  expect(retry[1]).toEqual(first[1]);
  expect(other[1].clientMessageId).not.toBe(first[1].clientMessageId);
  expect(store.getState().chat.threads["me:b"].messages).toHaveLength(1);
});
