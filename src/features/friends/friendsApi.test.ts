import type { AxiosAdapter, InternalAxiosRequestConfig } from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { fetchProfileRequest, friendActionRequest } from "./friendsApi";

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

it("encodes the user ID in profile requests", async () => {
  respond({ id: "a/b", username: "Ann", relationship: "none" });
  await fetchProfileRequest("a/b");
  expect(lastRequest().url).toBe("/user/a%2Fb");
});

it.each([
  ["accept", "post", "/friends/requests/u2/accept"],
  ["decline", "post", "/friends/requests/u2/decline"],
  ["cancel", "post", "/friends/requests/u2/cancel"],
  ["remove", "delete", "/friends/u2"],
  ["block", "post", "/friends/blocks/u2"],
  ["unblock", "delete", "/friends/blocks/u2"],
] as const)("sends %s to %s %s", async (action, method, url) => {
  respond();
  await expect(friendActionRequest(action, "u2")).resolves.toBeNull();
  expect(lastRequest().method).toBe(method);
  expect(lastRequest().url).toBe(url);
  if (method === "post") expect(lastRequest().data).toBe("{}");
});

it("reports a request the other user already sent as incoming", async () => {
  respond({ status: "pending", requester: "u2", recipient: "me" });
  await expect(friendActionRequest("request", "u2")).resolves.toBe("incoming");
  respond({ status: "pending", requester: "me", recipient: "u2" });
  await expect(friendActionRequest("request", "u2")).resolves.toBe("outgoing");
  respond({ status: "accepted", requester: "u2", recipient: "me" });
  await expect(friendActionRequest("request", "u2")).resolves.toBe("friends");
});
