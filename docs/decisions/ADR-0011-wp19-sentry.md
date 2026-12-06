# ADR-0011 — Server-side Sentry for error aggregation

**Status:** Accepted
**Date:** 2026-12-07
**Context:** WP19 monitoring; approved by the owner

## Context

The application logs structured errors to stdout, and Coolify keeps container
logs, but nothing aggregates them, deduplicates them, or alerts on a spike. The
only alerts are UptimeRobot availability checks and the backup heartbeat. A
checkout regression that returns 500 on one route would not page anyone; it
would only be noticed by a customer or by reading logs.

`AGENTS.md` §14 requires an ADR for a new dependency. This is that ADR. The
roadmap already budgets Sentry's free tier (5,000 errors/month).

## Decision

Add `@sentry/nextjs` and use it **server-side only**.

- No browser SDK, no client bundle growth, no session replay, no performance
  tracing (`tracesSampleRate: 0`). Errors only.
- `instrumentation.ts` initializes the Node.js runtime and exports
  `onRequestError = Sentry.captureRequestError`, which covers route handlers,
  server components, and server actions without touching each call site.
- `SENTRY_DSN` is optional. Without it the SDK is never initialized; local
  development and tests behave exactly as before.
- The Coolify compose file declares container environment explicitly, so
  `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, and `SOURCE_COMMIT`
  are mapped there. A variable set only in the Coolify dashboard would not
  reach the container.
- No `withSentryConfig`, no source-map upload, no build plugin. The build does
  not need a Sentry auth token, and stack traces remain minified in Sentry.
  Source maps are a follow-up if the minified frames prove hard to read.

### Privacy

The storefront handles names, phones, and addresses. Sentry must not receive
them (`AGENTS.md` §8).

SDK v11 exposes `dataCollection`; it is set to collect nothing:

```ts
dataCollection: {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
}
```

`beforeSend` in `src/lib/sentry.ts` is a second layer: it deletes `user`,
reduces `request` to the path and method, masks any key matching
phone/address/email/token/cookie/password/secret/session, recursively in
nested objects and arrays, and replaces Bangladeshi phone numbers and email
addresses inside messages, tags, breadcrumbs, log entries, and exception
values. Stack-frame source snippets and local variables are dropped entirely,
because a source line or variable can contain arbitrary customer text. A unit
test pins each of those cases, and a local envelope capture confirmed that a
thrown event with a phone, email, and address contains none of the raw values.

### Environment and release

- `SENTRY_ENVIRONMENT` sets the environment; when unset, a staging `APP_URL`
  maps to `staging`, otherwise `NODE_ENV`.
- `SENTRY_RELEASE` sets the release; when unset, `SOURCE_COMMIT` (Coolify) is
  used, so an alert points at the deployed commit.

## Consequences

- A new dependency tree (37 packages). Server bundle only; the shared client
  bundle stays at 103 kB.
- Errors are visible within seconds of the first request after a deploy. A
  deliberately thrown test error is the acceptance check on staging.
- The worker process (`src/server/worker.ts`) does **not** import the SDK, so
  pg-boss failures are still only in logs and the email outbox. Extending the
  same `Sentry.init` to the worker is a small follow-up if queue failures need
  alerting.
- Sentry's free tier is sufficient at launch; a paid plan is only needed above
  5,000 errors/month or for longer retention.

## Alternatives considered

- **Keep logs only.** Rejected: no alerting, no deduplication, and reading
  Coolify logs is reactive.
- **Client-side Sentry too.** Rejected for now: the highest-risk errors are
  server-side (checkout, inventory, admin transitions), and browser events
  would capture page data and session context that need more scrubbing.
- **Self-hosted GlitchTip.** Rejected: another service to run on a 4-CPU VPS
  for no benefit at this volume.
