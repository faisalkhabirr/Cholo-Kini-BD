import * as Sentry from "@sentry/nextjs";

/**
 * Next.js calls this once per runtime at boot. Only the Node.js runtime is
 * initialized: there are no edge routes and no browser SDK.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  }
}

/**
 * Captures errors thrown by route handlers, server components, and server
 * actions without touching each call site. No-op when SENTRY_DSN is unset.
 */
export const onRequestError = Sentry.captureRequestError;
