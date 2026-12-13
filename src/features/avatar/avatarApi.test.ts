import axios from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client";
import { removeAvatarRequest, uploadAvatar } from "./avatarApi";

afterEach(() => vi.restoreAllMocks());

const user = { _id: "u1", username: "sora", email: "s@example.com", avatar: "https://ik.imagekit.io/test/a.webp" };

describe("avatar API", () => {
  it("signs an avatar upload, sends the file to ImageKit and saves it on the account", async () => {
    const sign = vi.spyOn(apiClient, "post").mockResolvedValue({ data: {
      token: "signed", expire: 1, fields: { folder: "/instaverse/avatars/u1", fileName: "id.webp" },
    } });
    const upload = vi.spyOn(axios, "post").mockResolvedValue({ data: {
      url: "https://ik.imagekit.io/test/a.webp", fileId: "file-1", fileType: "image",
    } });
    const save = vi.spyOn(apiClient, "put").mockResolvedValue({ data: { user } });
    const image = new Blob(["webp"], { type: "image/webp" });

    await expect(uploadAvatar(image)).resolves.toEqual(user);
    expect(sign).toHaveBeenCalledWith("/images/upload-auth", { type: "image/webp", size: 4, purpose: "avatar" });
    const body = upload.mock.calls[0][1] as FormData;
    expect((body.get("file") as File).name).toBe("id.webp");
    expect(body.get("folder")).toBe("/instaverse/avatars/u1");
    expect(save).toHaveBeenCalledWith("/user/me/avatar", { avatarFileId: "file-1" });
  });

  it("does not save the avatar when the upload fails", async () => {
    vi.spyOn(apiClient, "post").mockResolvedValue({ data: { token: "signed", fields: {} } });
    vi.spyOn(axios, "post").mockRejectedValue(new Error("offline"));
    const save = vi.spyOn(apiClient, "put");
    await expect(uploadAvatar(new Blob(["x"], { type: "image/webp" }))).rejects.toThrow("offline");
    expect(save).not.toHaveBeenCalled();
  });

  it("removes the avatar", async () => {
    const remove = vi.spyOn(apiClient, "delete").mockResolvedValue({ data: { user: { ...user, avatar: undefined } } });
    expect((await removeAvatarRequest()).avatar).toBeUndefined();
    expect(remove).toHaveBeenCalledWith("/user/me/avatar");
  });
});
