# ThreeCart documentation

This folder is the source of truth for architecture, operations, and delivery. `AGENTS.md` at the repository root is the binding contract for coding sessions.

## Status

WP0 creates the minimum guardrails so the first code is not built on assumptions:

- `plan.md` — master plan summary
- `docs/13-roadmap.md` — WP0–WP21, purchase timing, gates
- `AGENTS.md` — binding engineering rules
- `README.md` — local setup and WP0 acceptance

The detailed documents below are created. Each work package updates the relevant document when behavior changes; do not let docs drift from code.

Production and staging are live (`https://threecartbd.shop`,
`https://staging.threecartbd.shop`) after the 2026-12-13 ThreeCart cutover.
For incidents start at `ops/recovery-map.md`; cutover evidence is in
`ops/threecart-migration.md`.

| File | Contents | Relevant phase |
|---|---|---|
| `01-overview.md` | Executive summary, decisions, assumptions, feature split | WP0–WP1 |
| `02-roles-flows.md` | Owner/manager/moderator/worker permissions, customer/admin flows | WP2 |
| `03-architecture.md` | Mermaid architecture, ADRs, monolith vs services, MongoDB vs PostgreSQL | WP0–WP1 |
| `04-database.md` | Full Drizzle schema, ER diagram, indexes, constraints | WP1 |
| `05-api.md` | REST `/api/v1`, RFC 7807 errors, auth, rate limits | WP2+ |
| `06-orders-inventory.md` | State machine, reserve/confirm/ship/deduct, 72h expiry, edge cases | WP8–WP10 |
| `07-frontend.md` | Page map, design system, gallery, carousel, mobile, SEO | WP5–WP7 |
| `08-admin.md` | Admin screens, order detail, inventory, delivery, reports | WP9–WP13 |
| `09-security.md` | Threat model, OWASP controls, sessions, uploads, PII | WP2, WP15 |
| `10-scalability-infra.md` | Load estimates, caching, scaling triggers, VPS, CI/CD, backups | WP18–WP19 |
| `11-domain-services.md` | Domain/DNS/SSL/email, R2, Resend, Cloudflare, Meta | WP18 |
| `12-costs.md` | BDT/USD launch/growth/high traffic, free-tier limits | WP18 |
| `13-roadmap.md` | **Created.** WP0–WP21, purchase timing, gates | All |
| `14-qa-launch-risks.md` | Test plan, UAT, launch checklist, risk register | WP17–WP21 |
| `perf/wp17-local.md` | WP17 local suites, Lighthouse, k6 results, and limitations | WP17 |
| `perf/wp18-staging.md` | WP18 staging acceptance: deploy pipeline, k6 smoke, Lighthouse, open items | WP18 |
| `ops/backups.md` | Backup and restore runbook: R2 bucket, age, rclone, systemd timer, drill | WP19 |
| `ops/monitoring.md` | UptimeRobot checks, the alert runbook, and the Sentry wiring | WP19 |
| `ops/launch-runbook.md` | Production cutover, Cloudflare settings, go/no-go gate, hypercare | WP21 |
| `ops/owner-recovery.md` | VPS break-glass recovery for an Owner's password or 2FA (and staff reset runbook) | WP21+ |
| `ops/threecart-migration.md` | Brand/domain cutover: DNS records, staging rename, production launch, redirects, rollback | WP21 |
| `ops/recovery-map.md` | One-page incident/recovery map: names, paths, secret locations (no values), restore and rebuild quick steps | WP21+ |
| `uat/wp20-uat.md` | Staff UAT pack: 20-order matrix, stock assertions, role/mobile/report checks, sign-off | WP20 |
| `15-structure-agents.md` | Folder structure, module boundaries, AI workflow | WP1+ |
| `16-production-guide.md` | Staging/Coolify build, deploy, migration, noindex, smoke, rollback runbook | WP18–WP21 |
| `17-purchase-timeline.md` | Purchase checklist with status and exact costs | Phase 2 |
| `decisions/ADR-0001-wp7-cart-and-checkout-ui.md` | Cart store and checkout form dependencies | WP7 |
| `decisions/ADR-0002-wp8-transactional-checkout.md` | Atomic reservation, idempotency, access keys, rate limits | WP8 |
| `decisions/ADR-0003-wp9-order-state-and-realtime.md` | CAS transitions, inventory effects, audit, SSE | WP9 |
| `decisions/ADR-0004-wp10-worker-and-reconciliation.md` | pg-boss schedules, expiry, extension, reconciliation | WP10 |
| `decisions/ADR-0005-wp12-email-delivery.md` | Resend/Brevo adapters, retries, suppression, webhook | WP12 |
| `decisions/ADR-0006-wp13-reports.md` | Dhaka periods, revenue definitions, role limits | WP13 |
| `decisions/ADR-0007-wp14-analytics.md` | Consent, GA4/Meta, hashed purchase events, attribution | WP14 |
| `decisions/ADR-0008-wp15-security-hardening.md` | Nonce CSP, dynamic tradeoff, CSRF, rate limits, PostCSS override | WP15 |
| `decisions/ADR-0009-wp16-performance-accessibility.md` | Data caching, lazy lightbox, focus/reduced-motion fixes | WP16 |
| `decisions/ADR-0010-wp18-staging-container-deploy.md` | Multi-stage Docker build, Compose stack, migration gate, noindex, env split | WP18 |
| `decisions/ADR-0011-wp19-sentry.md` | Server-only Sentry, no PII collection, optional DSN, release from commit | WP19 |

## Working rule

No work package starts without:

1. A short plan: files, tests, assumptions.
2. Explicit approval.
3. Typecheck, lint, and tests passing.
4. Acceptance criteria met or reported as not met.

No commit or push without explicit approval for that change set.

## Binding decisions

The short version is in `plan.md`. The enforceable version is in `AGENTS.md`. If they ever conflict, **AGENTS.md wins** until the plan is corrected with an ADR.
