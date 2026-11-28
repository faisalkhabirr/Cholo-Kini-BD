"use client";

import { useEffect, useRef, useState } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;
const TEST_BYPASS =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_TURNSTILE_TEST_BYPASS === "1";

type Status = "loading" | "ready" | "error" | "missing";

export function CheckoutTurnstile({
  onToken,
}: {
  onToken: (token: string | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>(SITE_KEY ? "loading" : "missing");

  useEffect(() => {
    if (TEST_BYPASS) {
      setStatus("ready");
      onToken("e2e-test-token");
      return;
    }

    if (!SITE_KEY) {
      onToken(null);
      return;
    }

    let cancelled = false;
    let widgetId: string | null = null;

    const render = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      widgetId = window.turnstile.render(containerRef.current, {
        sitekey: SITE_KEY,
        theme: "light",
        size: "flexible",
        callback: (token) => {
          setStatus("ready");
          onToken(token);
        },
        "expired-callback": () => {
          setStatus("error");
          onToken(null);
        },
        "error-callback": () => {
          setStatus("error");
          onToken(null);
        },
      });
    };

    const scriptSelector = 'script[data-turnstile="true"]';
    const existing = document.querySelector<HTMLScriptElement>(scriptSelector);

    if (window.turnstile) {
      render();
    } else if (existing) {
      existing.addEventListener("load", render);
    } else {
      const script = document.createElement("script");
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.dataset.turnstile = "true";
      script.addEventListener("load", render);
      script.addEventListener("error", () => {
        setStatus("error");
        onToken(null);
      });
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
      existing?.removeEventListener("load", render);
      if (widgetId && window.turnstile) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [onToken]);

  if (TEST_BYPASS) {
    return (
      <p className="rounded-xl border border-line bg-sand/60 p-4 text-xs text-ink/60">
        Test bot check enabled for browser tests.
      </p>
    );
  }

  if (status === "missing") {
    return (
      <p
        role="status"
        className="rounded-xl border border-line bg-sand/60 p-4 text-xs leading-5 text-ink/60"
      >
        Bot protection is not configured on this deployment. Order placement stays
        disabled until Turnstile keys are set.
      </p>
    );
  }

  return (
    <div>
      <div ref={containerRef} />
      {status === "loading" ? (
        <p className="text-xs text-ink/60" aria-live="polite">
          Loading bot check…
        </p>
      ) : null}
      {status === "error" ? (
        <p className="text-xs text-danger" role="alert">
          The bot check failed or expired. Refresh the page to try again.
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {status === "ready" ? "Bot check complete." : ""}
      </p>
    </div>
  );
}
