"use client";

import { useEffect, useState } from "react";
import {
  CONSENT_EVENT,
  CONSENT_OPEN_EVENT,
  getConsent,
  saveConsent,
  type Consent,
} from "@/lib/consent";

export function ConsentBanner() {
  const [consent, setConsent] = useState<Consent | null>(null);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const stored = getConsent();
    setConsent(stored);
    setOpen(!stored);
    if (stored) {
      setAnalytics(stored.analytics);
      setMarketing(stored.marketing);
    }

    const onOpen = () => {
      const current = getConsent();
      setAnalytics(current?.analytics ?? false);
      setMarketing(current?.marketing ?? false);
      setCustom(true);
      setOpen(true);
    };
    const onChange = (event: Event) => {
      setConsent((event as CustomEvent<Consent>).detail);
    };

    window.addEventListener(CONSENT_OPEN_EVENT, onOpen);
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => {
      window.removeEventListener(CONSENT_OPEN_EVENT, onOpen);
      window.removeEventListener(CONSENT_EVENT, onChange);
    };
  }, []);

  function choose(all: boolean) {
    const saved = saveConsent({
      analytics: all,
      marketing: all,
    });
    setConsent(saved);
    setAnalytics(saved.analytics);
    setMarketing(saved.marketing);
    setOpen(false);
    setCustom(false);
  }

  function saveCustom() {
    const saved = saveConsent({ analytics, marketing });
    setConsent(saved);
    setOpen(false);
    setCustom(false);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-title"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-2xl rounded-2xl border border-line bg-paper p-4 shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[440px]"
    >
      <h2 id="consent-title" className="font-display text-xl">
        Your privacy choices
      </h2>
      <p className="mt-1 text-sm leading-6 text-ink/60">
        Necessary cookies keep the cart working. Analytics and marketing scripts
        stay off until you allow them. We never send your phone, email, or address
        to analytics.
      </p>

      {custom ? (
        <div className="mt-3 space-y-2">
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-line px-3 text-sm">
            <span>Necessary</span>
            <input type="checkbox" checked disabled />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-line px-3 text-sm">
            <span>Analytics</span>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(event) => setAnalytics(event.target.checked)}
            />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-line px-3 text-sm">
            <span>Marketing</span>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(event) => setMarketing(event.target.checked)}
            />
          </label>
        </div>
      ) : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => choose(true)}
          className="flex h-11 flex-1 items-center justify-center rounded-full bg-ink px-4 text-sm font-medium text-paper"
        >
          Accept all
        </button>
        <button
          type="button"
          onClick={() => choose(false)}
          className="flex h-11 flex-1 items-center justify-center rounded-full border border-line px-4 text-sm"
        >
          Necessary only
        </button>
        {custom ? (
          <button
            type="button"
            onClick={saveCustom}
            className="flex h-11 flex-1 items-center justify-center rounded-full border border-line px-4 text-sm"
          >
            Save choices
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCustom(true)}
            className="flex h-11 flex-1 items-center justify-center rounded-full border border-line px-4 text-sm"
          >
            Customise
          </button>
        )}
      </div>

      {consent ? (
        <p className="mt-2 text-xs text-ink/60">
          You can change this later from “Privacy choices” in the footer.
        </p>
      ) : null}
    </div>
  );
}

export function ConsentSettingsButton({
  className = "min-h-11 text-left text-sm text-ink/60 hover:text-ink",
}: {
  className?: string;
} = {}) {
  return (
    <button
      type="button"
      onClick={() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent(CONSENT_OPEN_EVENT));
        }
      }}
      className={className}
    >
      Privacy choices
    </button>
  );
}
