import { Button, Input } from "antd";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";

import KapsuleMark from "../../../components/ui/KapsuleMark";
import { resendVerification, verifyEmail, type VerificationResult } from "../authApi";
import styles from "./AuthForm.module.css";

function VerificationCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <div className={styles.column}>
        <section className={`${styles.box} ${styles.formBox}`}>
          <Link to="/" className={styles.brand} aria-label="Kapsule home">
            <KapsuleMark size={48} />
          </Link>
          <h1>{title}</h1>
          {children}
          <p className={styles.guest}><Link to="/authForm">Back to sign in</Link></p>
        </section>
      </div>
    </div>
  );
}

export function CheckInbox() {
  const { state } = useLocation();
  const registeredEmail = typeof state?.email === "string" ? state.email : "";
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  async function resendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    const email = registeredEmail || String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setStatus("sending");
    try {
      await resendVerification(email);
      setStatus("sent");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <VerificationCard title={registeredEmail ? "Check your inbox" : "Request a new verification link"}>
      <form onSubmit={resendLink}>
        {registeredEmail ? (
          <p>Check <strong>{registeredEmail}</strong> for your verification link.</p>
        ) : (
          <label>Email address
            <Input type="email" name="email" autoComplete="email" required />
          </label>
        )}
        <Button type="primary" className={styles.submit} loading={status === "sending"} htmlType="submit" block>
          Resend verification email
        </Button>
      </form>
      {status === "sent" && <p role="status">If your email is awaiting verification, check your inbox for a new link.</p>}
      {status === "failed" && <p className={styles.error} role="alert">Unable to resend the email. Please try again.</p>}
    </VerificationCard>
  );
}

const resultCopy = {
  verified: ["Email verified", "You can now sign in with your email address."],
  expired: ["This link has expired", "Request a fresh verification email to continue."],
  invalid: ["This link is invalid", "Open the complete link from your latest verification email."],
} as const;

export function VerifyEmail() {
  const { hash } = useLocation();
  const token = new URLSearchParams(hash.slice(1)).get("token")?.trim() ?? "";
  return <VerificationForm key={token} token={token} />;
}

function VerificationForm({ token }: { token: string }) {
  const [result, setResult] = useState<VerificationResult | null>(token ? null : "invalid");
  const [status, setStatus] = useState<"idle" | "verifying" | "failed">("idle");

  async function confirmEmail() {
    if (status === "verifying") return;
    setStatus("verifying");
    try {
      setResult(await verifyEmail(token));
    } catch {
      setStatus("failed");
    }
  }

  if (result) {
    const [title, message] = resultCopy[result];
    return (
      <VerificationCard title={title}>
        <p role="status">{message}</p>
        {result !== "verified" && <Link to="/check-inbox">Request a new link</Link>}
      </VerificationCard>
    );
  }

  return (
    <VerificationCard title="Verify your email">
      <p>Confirm that this email address belongs to you.</p>
      <Button type="primary" className={styles.submit} loading={status === "verifying"} onClick={confirmEmail} block>
        Verify email
      </Button>
      {status === "failed" && <p className={styles.error} role="alert">Unable to verify your email right now. Please try again.</p>}
    </VerificationCard>
  );
}
