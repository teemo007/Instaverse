import type { AxiosAdapter } from "axios";
import { expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { likeStoryRequest } from "./storiesApi";

it("sends a JSON object when toggling a story like", async () => {
  const adapter = vi.fn<AxiosAdapter>(async (config) => ({
    config, data: {}, headers: {}, status: 200, statusText: "OK",
  }));
  const previousAdapter = apiClient.defaults.adapter;
  apiClient.defaults.adapter = adapter;
  try {
    await likeStoryRequest("story-1");
    const [request] = adapter.mock.calls[0];
    expect(request.data).toBe("{}");
    expect(request.headers.getContentType()).toBe("application/json");
  } finally {
    apiClient.defaults.adapter = previousAdapter;
  }
});
