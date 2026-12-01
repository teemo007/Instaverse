// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, useRoutes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { apiClient } from "../../../api/client";
import { router as appRouter } from "../../../app/router";
import { authReducer } from "../authSlice";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function AppRoutes() {
  return useRoutes(appRouter.routes);
}

function openPage(url: string, state?: { mode: "signUp" }) {
  const store = configureStore({ reducer: { auth: authReducer } });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={state ? [{ pathname: url, state }] : [url]}>
        <AppRoutes />
      </MemoryRouter>
    </Provider>,
  );
  return store;
}

it("takes a pending password registration to the inbox and resends to the same email", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {},
    addEventListener() {}, removeEventListener() {} }));
  const post = vi.spyOn(apiClient, "post")
    .mockResolvedValueOnce({ data: { verificationRequired: true } })
    .mockRejectedValueOnce({ status: 503 })
    .mockResolvedValueOnce({ status: 202 });
  const store = openPage("/authForm", { mode: "signUp" });
  for (const [label, value] of [
    ["Email address", "reader@example.com"], ["Username", "reader"],
    ["Password", "sample password"], ["Confirm password", "sample password"],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
  expect(await screen.findByRole("heading", { name: "Check your inbox" })).toBeVisible();
  expect(store.getState().auth.user).toBeNull();
  expect(store.getState().auth.csrfToken).toBeNull();
  expect(screen.getByText("reader@example.com")).toBeVisible();
  const button = screen.getByRole("button", { name: /resend/i });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent(/try again/i);
  fireEvent.click(button);
  expect(await screen.findByRole("status")).toHaveTextContent(/check your inbox/i);
  expect(post).toHaveBeenLastCalledWith("/user/resend-verification", { email: "reader@example.com" });
});

it.each([
  [204, /email verified/i], [410, /link has expired/i], [400, /link is invalid/i],
] as const)("shows the verification result for HTTP %i", async (status, heading) => {
  const post = vi.spyOn(apiClient, "post");
  if (status === 204) post.mockResolvedValue({ status });
  else post.mockRejectedValue({ status, message: "Verification failed" });
  openPage("/verify-email#token=test%2Btoken");
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /verify email/i }));
  expect(await screen.findByRole("heading", { name: heading })).toBeVisible();
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith("/user/verify-email", { token: "test+token" });
});

it("offers a fresh link when opened without a token on a different device", async () => {
  const post = vi.spyOn(apiClient, "post").mockResolvedValue({ status: 202 });
  openPage("/verify-email");
  expect(screen.getByRole("heading", { name: /link is invalid/i })).toBeVisible();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("link", { name: /request a new link/i }));
  fireEvent.change(await screen.findByLabelText("Email address"), { target: { value: "reader@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: /resend/i }));
  expect(await screen.findByRole("status")).toHaveTextContent(/check your inbox/i);
  expect(post).toHaveBeenCalledWith("/user/resend-verification", { email: "reader@example.com" });
});

it("allows retry after a temporary verification failure", async () => {
  const post = vi.spyOn(apiClient, "post").mockRejectedValueOnce({ status: 503 }).mockResolvedValueOnce({ status: 204 });
  openPage("/verify-email#token=retry");
  fireEvent.click(screen.getByRole("button", { name: /verify email/i }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/try again/i);
  fireEvent.click(screen.getByRole("button", { name: /verify email/i }));
  expect(await screen.findByRole("heading", { name: /email verified/i })).toBeVisible();
  expect(post).toHaveBeenCalledTimes(2);
});
