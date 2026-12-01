// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../../api/client";
import PasswordRecovery from "./PasswordRecovery";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function openForm(mode: "forgot" | "reset", hash = "") {
  render(
    <MemoryRouter initialEntries={[`/${mode}-password${hash}`]}>
      <PasswordRecovery mode={mode} />
    </MemoryRouter>,
  );
}

describe("password recovery", () => {
  it.each(["known", "unknown"])("confirms accepted requests identically for a %s email", async (kind) => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ status: 202, data: { kind } });
    openForm("forgot");
    const email = `${kind}@example.com`;
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: email } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("If an account exists for that email, you will receive a password reset link.");
    expect(screen.getByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(post).toHaveBeenCalledWith("/user/password/forgot", { email });
  });

  it("offers a fresh link when the token is missing", () => {
    openForm("reset");
    expect(screen.getByRole("alert")).toHaveTextContent("incomplete");
    expect(screen.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("validates confirmation and submits the emailed token and new password", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ status: 204 });
    openForm("reset", "#token=test%2Bvalue");
    expect(screen.queryByRole("link", { name: /request a new link/i })).toBeNull();
    const password = "new password for test";
    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: password } });
    const confirmation = screen.getByLabelText("Confirm new password");
    fireEvent.change(confirmation, { target: { value: "mismatch" } });
    const submit = screen.getByRole("button", { name: "Reset password" });
    fireEvent.click(submit);
    expect(screen.getByRole("alert")).toHaveTextContent("do not match");
    expect(screen.queryByRole("link", { name: /request a new link/i })).toBeNull();
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(confirmation, { target: { value: password } });
    fireEvent.click(submit);
    expect(await screen.findByRole("status")).toHaveTextContent("Your password has been reset");
    expect(screen.queryByRole("link", { name: /request a new link/i })).toBeNull();
    expect(post).toHaveBeenCalledWith("/user/password/reset", { token: "test+value", password });
  });

  it("keeps a rejected reset recoverable", async () => {
    vi.spyOn(apiClient, "post").mockRejectedValue({ status: 400 });
    openForm("reset", "#token=expired");
    for (const label of [/^New password/, /Confirm new password/]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: "new password for test" } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("request a new link");
    expect(screen.getByRole("link", { name: /request a new link/i })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByRole("status")).toBeNull();
  });
});
