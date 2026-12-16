"use client";

import { useState } from "react";

type SetupResponse = {
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
};

export function SetupTwoFactorForm() {
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function startSetup() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/auth/2fa/setup", { method: "POST" });
      const body = (await response.json().catch(() => null)) as
        | { data?: SetupResponse; detail?: string }
        | null;
      if (!response.ok || !body?.data) {
        setError(body?.detail ?? "Could not start two-factor setup.");
        return;
      }
      setSetup(body.data);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/v1/auth/2fa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: { recoveryCodes: string[] }; detail?: string }
        | null;
      if (!response.ok || !body?.data) {
        setError(body?.detail ?? "Could not enable two-factor authentication.");
        return;
      }
      setRecoveryCodes(body.data.recoveryCodes);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (recoveryCodes) {
    return (
      <div className="mt-8 space-y-5">
        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-sm font-medium">Recovery codes</p>
          <p className="mt-1 text-xs text-ink/60">
            Store these offline. Each code works once. They are shown only now.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">
            {recoveryCodes.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={() => {
            window.location.href = "/admin";
          }}
          className="h-12 w-full rounded-lg bg-ink text-sm font-medium text-paper"
        >
          Continue to admin
        </button>
      </div>
    );
  }

  if (!setup) {
    return (
      <div className="mt-8 space-y-4">
        <p className="text-sm leading-6 text-ink/70">
          Two-factor authentication is required before you can open the admin
          portal.
        </p>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={startSetup}
          disabled={busy}
          className="h-12 w-full rounded-lg bg-ink text-sm font-medium text-paper disabled:opacity-50"
        >
          {busy ? "Preparing…" : "Set up two-factor authentication"}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={verify} className="mt-8 space-y-5">
      <div className="rounded-xl border border-line bg-surface p-5">
        <p className="text-sm font-medium">Scan this with your authenticator app</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={setup.qrDataUrl}
          alt="Two-factor authentication QR code"
          className="mt-4 h-48 w-48"
        />
        <p className="mt-3 text-xs text-ink/60">
          Manual key: <span className="font-mono">{setup.secret}</span>
        </p>
      </div>
      <div>
        <label htmlFor="setupCode" className="text-sm font-medium">
          Authentication code
        </label>
        <input
          id="setupCode"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-lg bg-ink text-sm font-medium text-paper disabled:opacity-50"
      >
        {busy ? "Verifying…" : "Enable two-factor authentication"}
      </button>
    </form>
  );
}
