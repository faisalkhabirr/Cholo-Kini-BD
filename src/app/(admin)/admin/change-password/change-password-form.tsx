"use client";

import { useState } from "react";

export function ChangePasswordForm({ twoFactorEnabled }: { twoFactorEnabled: boolean }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (newPassword.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }
    if (newPassword !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = (await response.json().catch(() => null)) as
        | { detail?: string; errors?: Record<string, string[]> }
        | null;
      if (!response.ok) {
        setError(
          body?.detail ??
            (body?.errors ? Object.values(body.errors).flat()[0] : undefined) ??
            "Could not change the password.",
        );
        return;
      }
      window.location.href = twoFactorEnabled ? "/admin" : "/admin/setup-2fa";
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-8 space-y-5">
      <div>
        <label htmlFor="currentPassword" className="text-sm font-medium">
          Current password
        </label>
        <input
          id="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
      </div>
      <div>
        <label htmlFor="newPassword" className="text-sm font-medium">
          New password
        </label>
        <input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
        <p className="mt-1 text-xs text-ink/60">At least 12 characters.</p>
      </div>
      <div>
        <label htmlFor="confirmPassword" className="text-sm font-medium">
          Confirm new password
        </label>
        <input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={12}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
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
        {busy ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}
