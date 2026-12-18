"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type AcceptResponse = {
  data?: {
    secret: string;
    otpauthUri: string;
    qrDataUrl: string;
    recoveryCodes: string[];
  };
  detail?: string;
};

export function AcceptInviteForm({ token: legacyToken = "" }: { token?: string }) {
  const [token, setToken] = useState(legacyToken);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [result, setResult] = useState<AcceptResponse["data"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // New invite links put the token in the fragment (#token=...) so it never
  // reaches server logs or Referer headers. Read it, then scrub the address bar.
  useEffect(() => {
    let fromHash: string | null = null;
    if (window.location.hash.startsWith("#token=")) {
      try {
        fromHash = decodeURIComponent(window.location.hash.slice("#token=".length));
      } catch {
        fromHash = null;
      }
    }
    const resolved = fromHash || legacyToken;
    if (resolved) setToken(resolved);
    if (legacyToken || window.location.hash.includes("token=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [legacyToken]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    if (!token) {
      setError("This invitation link is missing its token.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/v1/auth/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name, password }),
      });
      const body = (await response.json()) as AcceptResponse;
      if (!response.ok || !body.data) {
        setError(body.detail ?? "Could not accept the invitation.");
        return;
      }
      setResult(body.data);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="mt-8 space-y-5">
        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-sm font-medium">Scan this with your authenticator app</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={result.qrDataUrl}
            alt="Two-factor authentication QR code"
            className="mt-4 h-48 w-48"
          />
          <p className="mt-3 text-xs text-ink/60">
            Manual key: <span className="font-mono">{result.secret}</span>
          </p>
        </div>

        <div className="rounded-xl border border-line bg-sand/50 p-5">
          <p className="text-sm font-medium">Recovery codes</p>
          <p className="mt-1 text-xs text-ink/60">
            Store these offline. Each code works once.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">
            {result.recoveryCodes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
        </div>

        <Link
          href="/admin/login"
          className="flex h-12 w-full items-center justify-center rounded-lg bg-ink text-sm font-medium text-paper"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-5">
      <div>
        <label htmlFor="name" className="text-sm font-medium">
          Full name
        </label>
        <input
          id="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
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
          autoComplete="new-password"
          required
          minLength={12}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
        <p className="mt-1 text-xs text-ink/60">At least 12 characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="text-sm font-medium">
          Confirm password
        </label>
        <input
          id="confirm"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-lg bg-ink text-sm font-medium text-paper disabled:opacity-50"
      >
        {busy ? "Creating account…" : "Create account"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </form>
  );
}
