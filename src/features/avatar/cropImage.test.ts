// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { cropAvatar, validateAvatarSource } from "./cropImage";

afterEach(() => vi.restoreAllMocks());

const stubCanvas = (supported: string[]) => {
  const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: "", imageSmoothingQuality: "" };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (callback, type) {
    // Like real browsers, an unsupported type is encoded as PNG instead.
    callback(new Blob(["x"], { type: supported.includes(type!) ? type : "image/png" }));
  });
  return { context, toBlob };
};

const image = {} as HTMLImageElement;

describe("avatar cropping", () => {
  it("accepts large photos for cropping but not SVGs or empty files", () => {
    expect(() => validateAvatarSource(new File([new Uint8Array(8 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" }))).not.toThrow();
    expect(() => validateAvatarSource(new File(["<svg/>"], "a.svg", { type: "image/svg+xml" }))).toThrow();
    expect(() => validateAvatarSource(new File(["text"], "a.txt", { type: "text/plain" }))).toThrow();
    expect(() => validateAvatarSource(new File([], "empty.png", { type: "image/png" }))).toThrow();
  });

  it("draws the selected square at 512px and encodes it as WebP", async () => {
    const { context } = stubCanvas(["image/webp", "image/jpeg"]);
    const blob = await cropAvatar(image, { x: 100, y: 40, width: 2000, height: 2000 });
    expect(blob.type).toBe("image/webp");
    expect(context.drawImage).toHaveBeenCalledWith(image, 100, 40, 2000, 2000, 0, 0, 512, 512);
  });

  it("never upscales a small selection", async () => {
    const { context } = stubCanvas(["image/webp"]);
    await cropAvatar(image, { x: 0, y: 0, width: 300, height: 300 });
    expect(context.drawImage).toHaveBeenCalledWith(image, 0, 0, 300, 300, 0, 0, 300, 300);
  });

  it("falls back to JPEG where the browser cannot encode WebP", async () => {
    stubCanvas(["image/jpeg"]);
    expect((await cropAvatar(image, { x: 0, y: 0, width: 600, height: 600 })).type).toBe("image/jpeg");
  });
});
