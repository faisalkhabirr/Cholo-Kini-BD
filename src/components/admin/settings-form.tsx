"use client";

import { useRef, useState } from "react";
import { CartNoticeBar } from "@/components/cart/cart-notice-bar";
import { readApiError } from "@/lib/api-error";
import {
  CART_NOTICE_MAX_LENGTH,
  DEFAULT_CART_NOTICE,
} from "@/lib/cart-notice";
import { useToast } from "./toast-provider";

export function SettingsForm({ initialNotice }: { initialNotice: string }) {
  const toast = useToast();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState(initialNotice);
  const [savedNotice, setSavedNotice] = useState(initialNotice);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = notice !== savedNotice;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (!notice.trim()) {
      setError("Enter a notice message.");
      textareaRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/v1/admin/settings/cart-notice", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cartNotice: notice }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response);
        const message = parsed.errors.cartNotice?.[0] ?? parsed.message;
        setError(message);
        toast.error(parsed.message);
        window.requestAnimationFrame(() => textareaRef.current?.focus());
        return;
      }
      const body = (await response.json()) as {
        data?: { cartNotice?: string };
      };
      const next = body.data?.cartNotice ?? notice.trim();
      setNotice(next);
      setSavedNotice(next);
      setError(null);
      toast.success("Notice saved.");
    } catch {
      const message = "Network error. The notice was not saved.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="mt-6 space-y-6">
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-lg font-medium">Cart & checkout notice</h2>
        <p className="mt-1 text-sm text-ink/60">
          Shown as an always-visible red bar on the cart page, cart drawer and
          checkout page. English and Bangla text are supported.
        </p>
        <div className="mt-4">
          <label htmlFor="cart-notice" className="text-sm font-medium">
            Notice message
          </label>
          <textarea
            ref={textareaRef}
            id="cart-notice"
            rows={4}
            maxLength={CART_NOTICE_MAX_LENGTH}
            value={notice}
            onChange={(event) => {
              setNotice(event.target.value);
              if (error) setError(null);
            }}
            disabled={saving}
            aria-invalid={Boolean(error)}
            aria-describedby={
              error ? "cart-notice-error" : "cart-notice-hint"
            }
            className={`mt-1.5 min-h-28 w-full rounded-lg border bg-surface p-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
              error ? "border-danger" : "border-line"
            }`}
          />
          <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-ink/60">
            <p id="cart-notice-hint">
              Customers cannot dismiss this notice. Line breaks are preserved.
            </p>
            <p>
              {notice.length}/{CART_NOTICE_MAX_LENGTH}
            </p>
          </div>
          {error ? (
            <p
              id="cart-notice-error"
              role="alert"
              className="mt-1 text-xs text-danger"
            >
              {error}
            </p>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving || !dirty}
            className="min-h-11 rounded-lg bg-ink px-5 text-sm font-medium text-paper disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save notice"}
          </button>
          {dirty ? (
            <button
              type="button"
              onClick={() => {
                setNotice(savedNotice);
                setError(null);
              }}
              disabled={saving}
              className="min-h-11 rounded-lg border border-line px-4 text-sm disabled:opacity-40"
            >
              Reset
            </button>
          ) : null}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-medium">Preview</h2>
        <p className="mt-1 text-sm text-ink/60">
          This is how the notice appears on the storefront.
        </p>
        <CartNoticeBar
          notice={notice.trim() || DEFAULT_CART_NOTICE}
          className="mt-3"
        />
      </section>
    </form>
  );
}
