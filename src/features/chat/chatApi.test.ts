import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import {
  fetchMessagesRequest,
  markReadRequest,
  openConversationRequest,
  SEND_TIMEOUT_MS,
  sendMessageRequest,
} from "./chatApi";

let adapter: ReturnType<typeof vi.fn<AxiosAdapter>>;
let previousAdapter: typeof apiClient.defaults.adapter;

const respond = (data: unknown = {}) =>
  adapter.mockImplementation(async (config) => ({
    config, data, headers: {}, status: 200, statusText: "OK",
  }));
const lastRequest = (): InternalAxiosRequestConfig => adapter.mock.calls.at(-1)![0];

beforeEach(() => {
  adapter = vi.fn<AxiosAdapter>();
  previousAdapter = apiClient.defaults.adapter;
  apiClient.defaults.adapter = adapter;
});

afterEach(() => {
  apiClient.defaults.adapter = previousAdapter;
});

it("opens a conversation with a JSON body", async () => {
  respond({ id: "a:b" });
  await expect(openConversationRequest("b")).resolves.toBe("a:b");
  expect(lastRequest().method).toBe("post");
  expect(lastRequest().url).toBe("/conversations");
  expect(JSON.parse(lastRequest().data as string)).toEqual({ peerId: "b" });
});

it("encodes the conversation id and passes cursors as query params", async () => {
  respond([]);
  await fetchMessagesRequest("a:b", { after: 12 });
  expect(lastRequest().url).toBe("/conversations/a%3Ab/messages");
  expect(lastRequest().params).toEqual({ after: 12 });
});

it("sends the client message id with the text", async () => {
  respond({});
  await sendMessageRequest("a:b", { clientMessageId: "c1", text: "hi" });
  expect(lastRequest().url).toBe("/conversations/a%3Ab/messages");
  expect(JSON.parse(lastRequest().data as string)).toEqual({ clientMessageId: "c1", text: "hi" });
  expect(lastRequest().timeout).toBe(SEND_TIMEOUT_MS);
});

it("posts the read position", async () => {
  respond();
  await markReadRequest("a:b", 7);
  expect(lastRequest().url).toBe("/conversations/a%3Ab/read");
  expect(JSON.parse(lastRequest().data as string)).toEqual({ sequence: 7 });
});
