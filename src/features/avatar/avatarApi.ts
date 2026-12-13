import { apiClient } from "../../api/client";
import type { AuthUser } from "../auth/auth.types";
import { uploadImage } from "../stories/images";

export const setAvatarRequest = async (avatarFileId: string): Promise<AuthUser> => {
  const { data } = await apiClient.put<{ user: AuthUser }>("/user/me/avatar", { avatarFileId });
  return data.user;
};

export const removeAvatarRequest = async (): Promise<AuthUser> => {
  const { data } = await apiClient.delete<{ user: AuthUser }>("/user/me/avatar");
  return data.user;
};

export const uploadAvatar = async (image: Blob): Promise<AuthUser> => {
  const { fileId } = await uploadImage(image, "avatar");
  return setAvatarRequest(fileId);
};
