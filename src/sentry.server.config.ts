import * as Sentry from "@sentry/nextjs";
import { scrubSentryEvent } from "@/lib/sentry";

/**
 * Server-side error aggregation only. There is no browser SDK and no
 * performance tracing, so no client bundle grows and no request body is
 * captured. SENTRY_DSN is optional: without it this file does nothing.
 */
const dsn = process.env.SENTRY_DSN?.trim();

if (dsn) {
  const appUrl = process.env.APP_URL ?? "";
  const environment =
    process.env.SENTRY_ENVIRONMENT?.trim() ||
    (appUrl.includes("staging") ? "staging" : process.env.NODE_ENV);

  Sentry.init({
    dsn,
    environment,
    release:
      process.env.SENTRY_RELEASE?.trim() ||
      process.env.SOURCE_COMMIT?.trim() ||
      undefined,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
    },
    tracesSampleRate: 0,
    beforeSend: scrubSentryEvent,
    initialScope: {
      tags: { service: "web" },
    },
  });
}
