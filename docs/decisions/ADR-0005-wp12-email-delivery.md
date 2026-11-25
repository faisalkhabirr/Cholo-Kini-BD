# ADR-0005: Transactional email delivery and suppression

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP12 — email + pg-boss delivery

## Context

Order placement and status changes already write `email_outbox` rows in the same
transaction as the order. WP12 must deliver those rows through Resend with Brevo
as fallback, retry safely, and stop sending to bounced/complained addresses.

## Decision

1. **Outbox worker, not request-time email.** A pg-boss queue (`emails.send`) runs
   every minute and processes due `email_outbox` rows. No email provider is called
   inside an order transaction.
2. **Lease claim.** The worker claims due rows with `FOR UPDATE SKIP LOCKED`,
   increments `attempts`, and moves `next_attempt_at` forward by five minutes.
   It sends outside the database transaction, then records `sent`/`failed`.
3. **Retry policy.** Up to five attempts with linear minute backoff. Resend sends
   an `Idempotency-Key` equal to the outbox row ID. A crash after provider send but
   before the database update can still duplicate via Brevo, which has no
   idempotency key; the outbox minimizes but cannot mathematically eliminate that
   edge case.
4. **Provider adapters.** `EmailProvider` has Resend and Brevo implementations.
   Resend is tried first when configured; Brevo is the fallback. Missing
   `EMAIL_FROM` or both keys means the worker sends nothing and leaves rows
   pending — fail closed, not a fake success.
5. **Suppression.** `email_suppressions` is a case-insensitive email table.
   Pending/failed rows for suppressed recipients are marked `suppressed`, not
   retried. Bounces and complaints insert/update suppression.
6. **Signed webhook.** `POST /api/webhooks/email` verifies Resend/Svix HMAC
   signatures (five-minute tolerance), updates the outbox by provider message ID,
   and suppresses recipients. A missing webhook secret returns 503.
7. **Admin visibility.** Owner/Manager (`emails.manage`) can list the outbox and
   requeue a non-suppressed row. Worker cannot access the email log. Audit entries
   never include recipient addresses or message bodies.
8. **Templates.** Plain HTML/text templates are rendered from the order row and
   outbox payload. Only the order confirmation contains the private order access
   key; status emails do not invent a link without one.

## Consequences

- Configuring provider keys is enough to start draining pending mail; no schema
  change is needed.
- Brevo bounce webhooks are not implemented yet; Resend is the verified bounce
  path.
- Resend API failures fall through to Brevo if configured. The outbox does not
  store which provider won, only the provider message ID.
- Email log PII is restricted to Owner/Manager and never logged.
- No marketing/unsubscribe flow is added; these are transactional order emails.
