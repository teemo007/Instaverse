import type { AxiosAdapter } from "axios";
import { beforeEach, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import {
  createStoryRequest,
  deleteStoryRequest,
  fetchStoriesRequest,
  fetchStoryRequest,
  likeStoryRequest,
  updateStoryRequest,
} from "./storiesApi";

const cursor = "2026-01-01T00:00:00.000Z|507f191e810c19729de860ea";
const page = { items: [], nextCursor: cursor };
const adapter = vi.fn<AxiosAdapter>(async (config) => ({
  config, data: page, headers: {}, status: 200, statusText: "OK",
}));

beforeEach(() => {
  adapter.mockClear();
  const previousAdapter = apiClient.defaults.adapter;
  apiClient.defaults.adapter = adapter;
  return () => {
    apiClient.defaults.adapter = previousAdapter;
  };
});

it("loads the home feed and its next page from the paginated endpoint", async () => {
  const first = await fetchStoriesRequest();
  expect(first).toEqual(page);
  await fetchStoriesRequest({ before: cursor });

  const [[initial], [next]] = adapter.mock.calls;
  expect(apiClient.getUri(initial)).toBe("/api/v2/stories");
  const nextUrl = new URL(apiClient.getUri(next), "http://localhost");
  expect(nextUrl.pathname).toBe("/api/v2/stories");
  expect(nextUrl.searchParams.get("before")).toBe(first.nextCursor);
});

it("keeps the author filter when loading older profile posts", async () => {
  const userId = "507f191e810c19729de860eb";
  await fetchStoriesRequest({ userId });
  await fetchStoriesRequest({ userId, before: cursor });

  expect(adapter.mock.calls.map(([{ method, url, params }]) => ({ method, url, params }))).toEqual([
    { method: "get", url: "/v2/stories", params: { userId } },
    { method: "get", url: "/v2/stories", params: { userId, before: cursor } },
  ]);
});

it("keeps single posts and writes on their original routes", async () => {
  const input = { caption: "Sunset" };
  await fetchStoryRequest("story-1");
  await createStoryRequest(input);
  await updateStoryRequest("story-1", input);
  await deleteStoryRequest("story-1");
  await likeStoryRequest("story-1");

  expect(adapter.mock.calls.map(([request]) => [request.method, request.url])).toEqual([
    ["get", "/stories/story-1"],
    ["post", "/stories"],
    ["patch", "/stories/story-1"],
    ["delete", "/stories/story-1"],
    ["patch", "/stories/story-1/likeStroy"],
  ]);
});

it("sends a JSON object when toggling a story like", async () => {
  await likeStoryRequest("story-1");
  const [request] = adapter.mock.calls[0];
  expect(request.data).toBe("{}");
  expect(request.headers.getContentType()).toBe("application/json");
});
