import { apiClient } from "../../api/client";

export const requestPasswordReset = async (email: string): Promise<void> => {
  const response = await apiClient.post("/user/password/forgot", { email });
  if (response.status !== 202) throw new Error("Reset request was not accepted.");
};

export const resetPassword = async (token: string, password: string): Promise<void> => {
  await apiClient.post("/user/password/reset", { token, password });
};

import type {
  AuthSession,
  GoogleLinkValues,
  SignInValues,
  SignUpValues,
} from "./auth.types";

export const restoreSessionRequest = async (): Promise<AuthSession> => {
  const { data } = await apiClient.get<AuthSession>("/user/session");
  return data;
};

export const signInRequest = async (
  values: SignInValues,
): Promise<AuthSession> => {
  const { data } = await apiClient.post<AuthSession>("/user/signin", values);
  return data;
};

export const signUpRequest = async (
  values: SignUpValues,
): Promise<AuthSession> => {
  const { data } = await apiClient.post<AuthSession>("/user/signup", values);
  return data;
};

export const signOutRequest = async (): Promise<void> => {
  await apiClient.post("/user/signout", {});
};

export const signInWithGoogleRequest = async (
  credential: string,
): Promise<AuthSession> => {
  const { data } = await apiClient.post<AuthSession>("/user/google", {
    credential,
  });
  return data;
};

export const linkGoogleRequest = async (
  values: GoogleLinkValues,
): Promise<AuthSession> => {
  const { data } = await apiClient.post<AuthSession>("/user/google/link", values);
  return data;
};
