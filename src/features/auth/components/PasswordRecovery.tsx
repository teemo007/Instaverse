import { Button, Input } from "antd";
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";

import { requestPasswordReset, resetPassword } from "../authApi";
import styles from "./AuthForm.module.css";

type Mode = "forgot" | "reset";

const RecoveryForm = ({ mode, token }: { mode: Mode; token: string }) => {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const forgot = mode === "forgot";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    if (!forgot && password !== fields.get("confirmation")) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (forgot) await requestPasswordReset(String(fields.get("email")).trim());
      else await resetPassword(token, password);
      setDone(true);
    } catch {
      setError(forgot ? "Unable to request a reset right now. Please try again later."
        : "Unable to reset your password. Try again or request a new link.");
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p role="status">{forgot
    ? "If an account exists for that email, you will receive a password reset link."
    : "Your password has been reset. You can now sign in."}</p>;

  if (!forgot && !token) return <p role="alert">This reset link is incomplete.</p>;

  return (
    <form onSubmit={submit}>
      {forgot ? (
        <label>Email address
          <Input name="email" type="email" autoComplete="email" required />
        </label>
      ) : (
        <>
          <label>New password (12–128 characters)
            <Input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required />
          </label>
          <label>Confirm new password
            <Input name="confirmation" type="password" autoComplete="new-password" required />
          </label>
        </>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <Button className={styles.submit} type="primary" htmlType="submit" loading={busy} block>
        {forgot ? "Send reset link" : "Reset password"}
      </Button>
    </form>
  );
};

export default function PasswordRecovery({ mode }: { mode: Mode }) {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get("token")?.trim() ?? "";
  return (
    <div className={styles.page}>
      <section className={styles.column}>
        <div className={`${styles.box} ${styles.formBox}`}>
          <h1>{mode === "forgot" ? "Forgot password?" : "Choose a new password"}</h1>
          <RecoveryForm key={token} mode={mode} token={token} />
          {mode === "reset" && <p><Link to="/forgot-password">Request a new link</Link></p>}
          <p className={styles.guest}><Link to="/authForm">Back to sign in</Link></p>
        </div>
      </section>
    </div>
  );
}
