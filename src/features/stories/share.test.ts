// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { postPath, postUrl, sharePost } from "./share";

const stub = (name: "share" | "canShare" | "clipboard", value: unknown) =>
  Object.defineProperty(navigator, name, { configurable: true, value });

afterEach(() => {
  for (const name of ["share", "canShare", "clipboard"]) {
    Reflect.deleteProperty(navigator, name);
  }
});

const url = `${window.location.origin}/p/story-1`;

describe("post links", () => {
  it("point at the post page on this origin", () => {
    expect(postPath("story-1")).toBe("/p/story-1");
    expect(postPath("a/b?c")).toBe("/p/a%2Fb%3Fc");
    expect(postUrl("story-1")).toBe(url);
  });
});

describe("sharePost", () => {
  it("opens the share sheet when the browser has one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn();
    stub("share", share);
    stub("canShare", () => true);
    stub("clipboard", { writeText });

    expect(await sharePost("story-1", "kyle")).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "Post by kyle on Kapsule", url });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does nothing more when the person closes the share sheet", async () => {
    const writeText = vi.fn();
    stub("share", vi.fn().mockRejectedValue(new DOMException("Share canceled", "AbortError")));
    stub("clipboard", { writeText });

    expect(await sharePost("story-1", "kyle")).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the link when sharing is blocked or unsupported", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stub("clipboard", { writeText });

    expect(await sharePost("story-1", "kyle")).toBe("copied");

    stub("share", vi.fn().mockRejectedValue(new DOMException("Blocked", "NotAllowedError")));
    expect(await sharePost("story-1", "kyle")).toBe("copied");

    stub("share", vi.fn());
    stub("canShare", () => false);
    expect(await sharePost("story-1", "kyle")).toBe("copied");
    expect(navigator.share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledTimes(3);
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it("reports a failure when the link can't be copied", async () => {
    expect(await sharePost("story-1", "kyle")).toBe("failed");

    stub("clipboard", { writeText: vi.fn().mockRejectedValue(new Error("Denied")) });
    expect(await sharePost("story-1", "kyle")).toBe("failed");
  });
});
