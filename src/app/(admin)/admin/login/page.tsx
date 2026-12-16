"use client";

import Link from "next/link";
import { useState } from "react";

type LoginResponse = {
  data?: {
    twoFactorRequired?: boolean;
    user?: { mustChangePassword: boolean; twoFactorEnabled: boolean };
  };
  detail?: string;
};

function nextPath(user?: { mustChangePassword: boolean; twoFactorEnabled: boolean }): string {
  if (!user) return "/admin";
  if (user.mustChangePassword) return "/admin/change-password";
  if (!user.twoFactorEnabled) return "/admin/setup-2fa";
  return "/admin";
}

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submitCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = (await response.json()) as LoginResponse;

      if (!response.ok) {
        setError(body.detail ?? "Sign-in failed.");
        return;
      }

      if (body.data?.twoFactorRequired) {
        setTwoFactorRequired(true);
        setPassword("");
        return;
      }

      window.location.href = nextPath(body.data?.user);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/v1/auth/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = (await response.json()) as LoginResponse;

      if (!response.ok) {
        setError(body.detail ?? "Invalid code.");
        return;
      }

      window.location.href = nextPath(body.data?.user);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
      <div className="w-full max-w-md">
        <Link href="/" className="inline-flex min-h-11 items-center text-sm font-medium uppercase tracking-[0.2em] text-accent">
          ThreeCart
        </Link>
        <h1 className="mt-3 font-display text-3xl sm:text-4xl">Staff sign in</h1>
        <p className="mt-2 text-sm text-ink/60">
          Private portal. Every action is recorded.
        </p>

        {!twoFactorRequired ? (
          <form onSubmit={submitCredentials} className="mt-8 space-y-5">
            <div>
              <label htmlFor="email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
              />
            </div>
            <div>
              <label htmlFor="password" className="text-sm font-medium">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-lg bg-ink text-sm font-medium text-paper disabled:opacity-50"
            >
              {busy ? "Signing in…" : "Continue"}
            </button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="mt-8 space-y-5">
            <p className="text-sm text-ink/70">
              Enter the 6-digit code from your authenticator app.
            </p>
            <div>
              <label htmlFor="code" className="text-sm font-medium">
                Authentication code
              </label>
              <input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-center text-lg tracking-[0.3em] outline-none focus:border-accent"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-12 w-full rounded-lg bg-ink text-sm font-medium text-paper disabled:opacity-50"
            >
              {busy ? "Verifying…" : "Verify"}
            </button>
            <button
              type="button"
              onClick={() => {
                setTwoFactorRequired(false);
                setCode("");
                setError(null);
              }}
              className="w-full text-sm text-ink/60 underline"
            >
              Use a different account
            </button>
          </form>
        )}

        {error ? (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}
