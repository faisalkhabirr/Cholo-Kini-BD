"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function EmailResendButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/admin/emails/${id}/resend`, {
        method: "POST",
      });
      const body = (await response.json()) as { detail?: string };
      if (!response.ok) {
        setError(body.detail ?? "Could not requeue the email.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="text-right">
      <button
        type="button"
        onClick={resend}
        disabled={busy}
        className="min-h-11 rounded-lg border border-line px-3 text-xs disabled:opacity-50"
      >
        {busy ? "Requeuing…" : "Resend"}
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
