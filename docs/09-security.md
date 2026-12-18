# 09. Security plan

## 1. Assets and threat model

| Asset | Risk | Primary threats |
|---|---|---|
| Customer PII (name, phone, address, email) | Privacy, fraud, legal | Breach, IDOR, over-broad staff access, logs/exports |
| Staff accounts/sessions | Admin portal controls orders/stock/prices | Credential stuffing, phishing, session theft, insider misuse |
| Inventory/order integrity | Financial loss, trust | Overselling, race conditions, replay/double-submit, tampering |
| Uploads | Malware, XSS, storage abuse | Malicious files, oversized files, SSRF |
| Payments (P2) | PCI/fraud | Card leakage, forged IPN, replay |
| Backups | Recovery | Unencrypted storage, stolen credentials, untested restore |
| Domain/DNS/email | Brand takeover/phishing | Registrar/DNS account takeover, SPF/DKIM misconfig |

Assumptions: single tenant; staff trusted but least-privilege; customers untrusted; hosting provider not trusted for app authorization; biggest realistic risks are fake COD orders, credential stuffing, and an unpatched dependency.

## 2. Authentication and sessions

- Staff-only; no public signup; storefront has no staff-login link and `/admin` is `noindex`.
- Direct Owner-created staff receive a one-time temporary password (shown once, never emailed/logged), `must_change_password=true`, and must change password then enroll TOTP before any admin page or API works.
- `must_change_password` is enforced server-side in `requireRequestUser`/`requireRequestPermission` (403 `PASSWORD_CHANGE_REQUIRED`), not only by redirect; only change-password and logout are allowed while set.
- Invitations: random 32-byte token, hashed, single-use, 48h expiry; the token is carried in the link fragment (`#token=…`), read client-side and stripped from the address bar, so it never reaches server logs or Referer headers.
- Password: minimum 12 chars, passphrases allowed, no forced composition/rotation, breached-password check optional.
- Hash: **argon2id** (OWASP minimum profile: 19 MiB memory, 2 iterations, parallelism 1; recalibrate on a larger VPS if desired).
- TOTP 2FA for Owner/Manager; optional for Moderator/Worker with strong recommendation.
- Recovery codes: 10, hashed, single-use; regenerating invalidates old.
- DB sessions: random token in `__Host-tc_session` cookie (production); only SHA-256 hash stored.
- Cookie: HttpOnly, Secure, SameSite=Lax, Path=/, 7-day expiry; admin idle 12h.
- Rotate on login/privilege change; revoke other sessions on password change; revoke all sessions on role change, suspend, password reset, or 2FA reset.
- Logout deletes server-side session.
- No JWT in localStorage; no tokens in URLs.
- Login lockout: 5 failures/15min per IP+email; 20/hour/IP; generic errors.
- Password reset: Owner generates a one-time temporary password from the Staff page (target must change it at next sign-in); no self-service reset. Owner self-recovery (password or 2FA) uses the documented VPS break-glass command in `ops/owner-recovery.md`.
- 2FA secrets encrypted AES-256-GCM with env key; not queryable.

## 3. Authorization

- Roles: OWNER, MANAGER, MODERATOR, WORKER; static permission map.
- Every admin endpoint: `requireUser()` + `requirePermission()`.
- Order transitions also check state machine; CAS.
- Worker order queries scoped to fulfilment statuses in SQL; no Pending/Contacted PII.
- IDOR: every resource fetch checks permission/scope; never trust client IDs.
- Last active Owner cannot be deleted/suspended/demoted; serialized with an advisory lock in the transaction. Self role change/deactivation is blocked. 2FA and password resets of other staff revoke their sessions.
- Role change/suspend revokes sessions.
- Exports/customer edits audited with row counts.
- UI hiding is not authorization.

## 4. OWASP Top 10 controls

| Category | Controls |
|---|---|
| A01 Broken access control | Server RBAC, scoped queries, IDOR tests, deny by default, noindex admin |
| A02 Crypto failures | TLS, argon2id, encrypted 2FA, encrypted backups, HSTS, no secrets in git |
| A03 Injection | Drizzle parameterization, Zod, sanitized HTML, CSP, no shell with user input |
| A04 Insecure design | Reserve/confirm/ship, 72h expiry, idempotency, state machine, rate limits, least privilege |
| A05 Misconfiguration | Headers, no directory listing, no stack traces, least-privilege DB, SSH keys, non-root containers, pinned images |
| A06 Vulnerable components | Lockfile, Renovate/Dependabot, CI audit, monthly patch, critical 48h |
| A07 Auth failures | Lockout, 2FA, session rotation, generic errors, breached-password check, secure cookies, CSRF |
| A08 Integrity | Signed webhooks, CI checks, immutable image keys, SRI for third-party scripts |
| A09 Logging failures | Audit log, Sentry, uptime, auth/rate alerts, no PII/secrets |
| A10 SSRF | No user-supplied URL fetching; uploads from bytes; no URL preview feature |

## 5. Input and output

- Zod `.strict()` where possible; reject unknown keys.
- Phone normalize to `+8801[3-9]\d{8}`; reject invalid.
- Slug regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`; SKU allowed charset; price/qty bounds.
- Rich text allowlist (`p`, `ul`, `ol`, `li`, `strong`, `em`, `h2`, `h3`, `a[href^="https://"]`, `br`); sanitize server-side.
- React escapes; `dangerouslySetInnerHTML` only for sanitized product description.
- URLs: only `https://`; block `javascript:`, `data:`, `file:`.
- JSON body ≤1MB; upload ≤8MB; depth/size limits.
- No PII in URLs; tracking POST; confirmation access key.
- Errors: RFC 7807, no SQL/stack/PII.

## 6. CSRF, XSS, SQLi, SSRF

### CSRF

- SameSite=Lax; Origin/Sec-Fetch-Site check on cookie mutations.
- No state-changing GET.
- Checkout not cookie-authenticated: uses Turnstile + rate limits + idempotency.
- Auth endpoints have CSRF-safe design; login CSRF considered.

### XSS

- React escaping; sanitize rich text; no unsanitized `innerHTML`.
- CSP with nonces; no `unsafe-inline` for scripts.
- Escape OG/meta/JSON-LD values.
- Uploads served from `cdn.` with `Content-Disposition: inline`, `nosniff`.

### SQL injection

- Drizzle parameterization; raw SQL only via `sql` tagged templates.
- Sort/filter fields allowlisted; never user strings as column names.
- No NoSQL.

### SSRF

- No arbitrary URL fetch.
- Image processing uses uploaded bytes.
- Webhooks verify/parse provider payloads; no URL fetch.
- Future URL import: allowlist + block private IPs.

## 7. Rate limits and bots

| Control | Implementation |
|---|---|
| Cloudflare | WAF, rate limits, bot fight, “Under Attack” lever |
| Turnstile | Checkout; server verification; fail closed |
| Honeypot + time-to-submit | Hidden field empty; reject <3s |
| App limits | Checkout 5/h/IP + 3/h/phone; track 10/h; login 5/15min; admin 120/min; upload 30/h |
| Quantity caps | 5/line, 20/order |
| Phone validation | BD mobile; obvious fake patterns |
| Manual call | Real anti-fraud layer |
| Blocklist | Phone/IP for repeat pranksters; Owner-only, audited |
| Advance payment | Phase 2 for high-risk orders |

If Turnstile is unavailable, fail closed with a retry message; do not silently disable.

## 8. Upload security

- JPEG/PNG/WebP only; magic-byte verification.
- No SVG (XSS); no animated formats at launch.
- Max 8MB, max 10 files/product; reject <800×1000 or >6000×6000.
- Sharp re-encode; strip EXIF/GPS; random UUID keys.
- Separate `cdn.` domain; `Content-Type` detected; `nosniff`.
- Delete variants with image; audit.
- Rate-limit uploads; log actor/product/size.
- Optional ClamAV in Phase 2.

## 9. Secrets and infrastructure

- Secrets in Coolify env; never git/client.
- `AUTH_ENCRYPTION_KEY` is a base64 32-byte key; rotating it invalidates existing TOTP/recovery secrets, so plan a reset flow.
- `.env.example` placeholders; `.env*` ignored. The example key is development-only.
- Separate dev/staging/prod credentials; rotate on departure/leak.
- Password manager + offline recovery codes.
- DB user not superuser; least privilege; no public 5432.
- SSH key-only, no root login, UFW 22/80/443, fail2ban.
- Docker non-root, pinned images, no privileged.
- Cloudflare proxy, Full (strict), HSTS, WAF.
- Origin locked to Cloudflare (Authenticated Origin Pulls or firewall allowlist).
- Backups encrypted; separate R2 credentials; restore tested.
- Admin `X-Robots-Tag: noindex`.
- Monthly dependency updates; critical 48h.

## 10. Headers and CSP

```text
Strict-Transport-Security: max-age=31536000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
X-Frame-Options: DENY
Content-Security-Policy: default-src 'self';
  img-src 'self' data: https://cdn.threecartbd.shop https://www.facebook.com;
  script-src 'self' 'nonce-...' https://connect.facebook.net;
  connect-src 'self' https://graph.facebook.com https://www.google-analytics.com;
  frame-src https://www.facebook.com;
  style-src 'self' 'unsafe-inline';
  font-src 'self';
  object-src 'none';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none';
  upgrade-insecure-requests;
```

Start report-only, fix violations, enforce. Admin: noindex/nofollow.

## 11. PII and Bangladesh context

- Collect only name, phone, optional email, address, note.
- Purpose: fulfilment, support, fraud/legal/accounting.
- Access: role-based; Worker sees fulfilment only; exports audited.
- Logs: mask phone/email; never full address/access keys.
- No PII in URLs; confirmation access key; tracking POST.
- Retention: orders 5 years, marketing 24 months, audit 2 years, backups 30–90 days.
- Consent for analytics/marketing; privacy policy lists processors/countries.
- Cross-border hosting: Dhaka VPS, processors SG/US; disclose.
- Follow GDPR-like principles; verify Bangladesh Digital Commerce Guidelines/Consumer Rights Act and any new data-protection law.
- Breach response: detect, contain, assess, notify, postmortem.

## 12. Payments (Phase 2)

- Hosted gateway only; no card data.
- Verify signatures/IPN; idempotent webhooks.
- Store provider txn IDs/status only.
- Daily reconciliation gateway vs orders vs payouts.
- Refunds Owner/Manager with reason + audit.
- PCI scope SAQ-A/A-EP; confirm with provider.

## 13. Logging, monitoring, incident response

- Audit: login/logout/fail, role change, session revoke, order transition, customer edit, stock adjustment, product publish/delete, settings, export, 2FA reset.
- App logs: JSON, request id, route, status, latency; no bodies/PII.
- Sentry: errors/traces, release, PII scrubbing; alert on new issue/error spike.
- Uptime: `/api/health` every 1–5 min.
- Security alerts: repeated login failures, 403/429 spikes, unusual exports, failed webhook signatures.
- Incident: detect → contain/revoke/rotate → assess → eradicate → recover → notify → postmortem.
- Keep provider/lawyer contacts offline.

**PerfectV1 security audit hardening (2026-12-18):**
- Invitations moved to URL fragments; the invite API no longer returns a duplicate `token` field.
- Idempotency keys are bound to the original order payload (customer, address, note, shipping, items); a mismatched reuse returns 409 `IDEMPOTENCY_CONFLICT` without exposing the order or re-issuing its tracking cookie.
- Client IP resolution prefers `cf-connecting-ip` / `x-real-ip` and only falls back to the right-most valid `x-forwarded-for` entry; auth/admin audit metadata shares this helper and sanitises User-Agent values.
- Added limits for 2FA setup/enable, per-pending-session 2FA verification (5/15 min), session lookup, product detail/availability, OG images and uploads (30/h). Login runs a dummy Argon2 verify for missing/inactive accounts.
- Middleware rejects API request bodies over 1 MiB (uploads excepted), adds `Cache-Control: private, no-store, max-age=0` for sensitive APIs (`/admin/events` keeps SSE headers), plus `script-src-attr 'none'` and `X-Permitted-Cross-Domain-Policies: none`.
- Image upload route caps body size at 10 × 8 MB + overhead and rejects more than 10 files before parsing buffers.
- Sessions now expire after 12 hours idle (7-day absolute cap); `pnpm audit --prod` is clean and production containers are non-root.

**WP15 local status (2026-11-26):** nonce CSP and security headers enforced; CSRF origin/fetch-site check unit-tested; login/2FA/invite/quote/search/products/admin limits added; upload tests retained; local DB bound to 127.0.0.1; secrets scan clean; `pnpm audit --prod` clean after PostCSS override. Nonce CSP forced dynamic rendering; WP16 added data caching and retained the strict CSP. Browser CSP console, ZAP, Cloudflare origin lock, production SSH/backups, and monitoring remain staging/launch checks.

## 14. Security checklist before launch

- [ ] No default passwords; Owner created via CLI, 2FA.
- [ ] Session cookie flags verified in production.
- [ ] 2FA enforced for Owner/Manager; recovery codes stored.
- [x] Login lockout/rate limits tested (11th login request → 429).
- [ ] RBAC matrix tested per role via direct API calls (service/UI scope covered; HTTP matrix WP17).
- [ ] IDOR tests for orders/products/staff (service scope covered; HTTP matrix WP17).
- [x] CSRF origin check tested (unit + curl 403/401).
- [ ] XSS payloads in product description/notes sanitized (React escapes/plain text; formal payload test pending).
- [ ] SQLi attempts on search/filter/sort fail safely (Drizzle parameterized; formal test pending).
- [x] Upload magic-byte/size/type tests; SVG rejected; EXIF stripped.
- [ ] CSP enforced; no console violations (headers/nonce match; browser console pending).
- [x] HSTS/headers verified.
- [x] Turnstile fails closed; cannot bypass by omitting token.
- [ ] DB not public; least-privilege user (local 127.0.0.1; production pending).
- [ ] SSH key-only, root login off, firewall, fail2ban.
- [x] Secrets not in git/history; env separate.
- [ ] Backups encrypted; restore performed.
- [ ] Sentry/uptime alerts reach monitored channel.
- [x] Admin noindex; sitemap excludes.
- [ ] Privacy/terms/returns published; processors accurate.
- [x] Dependency audit no critical/high.
- [ ] ZAP baseline reviewed.
- [ ] Incident contacts/runbook printed.
