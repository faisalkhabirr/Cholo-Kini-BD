# 11. Domain, DNS, email, and third-party services

## 1. Domain

| TLD | Verdict | Notes |
|---|---|---|
| `.com` | **Preferred** | Most trusted, easiest to type, best brand protection |
| `.shop` | **Acceptable** | Works; semantically good; check renewal price |
| `.com.bd` | Local trust | Requires Trade License/local registrar; use as redirect if available |
| `.store`/`.xyz`/`.net` | Avoid | Weaker trust for a new commerce brand |

**Chosen:** `cholokinibd.shop`. Verify availability, first-year and renewal price, and register in the company’s name. If `cholokini.shop` or `cholokini.com` is available and affordable, prefer the shorter version.

Rules:
- Registrar lock, 2FA, auto-renew, WHOIS privacy, DNSSEC.
- Business owns the registrar account; not a freelancer.
- Cloudflare DNS regardless of registrar.
- Keep recovery codes offline.

## 2. Cloudflare DNS

| Type | Name | Value | Proxy | Purpose |
|---|---|---|---|---|
| `A` | `@` | VPS IPv4 | Proxied | Storefront/admin |
| `CNAME` | `www` | apex | Proxied | 301 to apex |
| `CNAME` | `cdn` | R2 custom domain | Proxied | Images |
| `CNAME` | `staging` | VPS/other | Proxied + Access | Staging |
| `MX` | `@` | Zoho/Google | DNS only | Mailboxes |
| `TXT` | `@` | SPF | DNS only | Email auth |
| `TXT` | `resend._domainkey` | Resend DKIM | DNS only | DKIM |
| `TXT` | `_dmarc` | `v=DMARC1; p=none; rua=...` | DNS only | DMARC |
| `TXT` | `@` | Google/Meta verification | DNS only | Search/Meta |
| `CAA` | `@` | Let’s Encrypt/Cloudflare | DNS only | Cert restriction |

- SSL/TLS: **Full (strict)**; origin cert via Caddy/Cloudflare Origin CA.
- Always Use HTTPS; HSTS after subdomains verified.
- One canonical host (`www` → apex or reverse).
- Staging: noindex + Cloudflare Access.
- Email DNS not proxied.

## 3. Cloudflare rules

- Cache static assets (`/_next/static/*`) and images (`cdn.*`) aggressively.
- Bypass `/admin*`, `/api/*`, `/checkout*`, `/order*`, `/cart*`.
- HTML: not edge-cached by default; Next.js caches at origin.
- Emergency viral lever: 30s anonymous HTML cache, then purge/revalidate.
- WAF managed rules; rate limits on `/api/v1/checkout`, `/api/v1/auth/login`, `/api/v1/orders/track`.
- Turnstile on checkout.
- Origin locked to Cloudflare: Authenticated Origin Pulls or firewall allowlist.
- Allow `facebookexternalhit` on public pages/OG images.

## 4. Email

| Piece | Choice |
|---|---|
| Mailboxes | Zoho Mail Free (5 users) or Cloudflare Email Routing |
| Transactional | Resend (Brevo fallback) |
| Sending domain | `cholokinibd.shop` |
| From | `orders@cholokinibd.shop` |
| Reply-To | `support@cholokinibd.shop` |

Steps:
1. Add domain to Resend; publish SPF/DKIM.
2. Keep one SPF record; include Zoho/Resend as needed.
3. DMARC `p=none` → monitor → `p=quarantine`.
4. Test Gmail/Outlook/Yahoo; check authentication headers.
5. Bounce webhook marks invalid; staff can correct/resend.
6. Never send transactional email from Gmail.

## 5. R2 buckets

| Bucket | Purpose | Access |
|---|---|---|
| `cholokini-images` | Product originals + AVIF/WebP variants | Public via `cdn.` custom domain; write via app token |
| `cholokini-backups` | Encrypted `pg_dump`, config | Private; write from VPS; read-only restore token offline |
| `cholokini-staging` | Staging images | Separate token |

- R2 free tier: 10GB storage, 1M Class A, 10M Class B, free egress (verify).
- Images immutable; new key per upload; 1-year cache.
- Backup bucket separate credentials; lifecycle 30/90 days.

## 6. Service table

| Service | Purpose | Cost (verify) | Why | Fallback |
|---|---|---|---|---|
| Cloudflare | DNS/CDN/WAF/Turnstile | Free | Best edge/price; BD PoPs | None comparable |
| R2 | Images/backups | 10GB free; $0.015/GB; egress free | Viral-safe cost | S3/CloudFront |
| Resend | Email | 3k/mo/100/day free; $20/50k | DX/webhooks | SES/Brevo |
| Zoho Mail | Mailboxes | Free 5 users/5GB | $0 professional | Google Workspace |
| ExonHost | VPS | ৳2,800/mo | Dhaka/BDIX, 8GB | DO/Hetzner |
| Sentry | Errors | Free 5k; Team ~$26 | Stack traces | Highlight |
| UptimeRobot | Uptime | Free | External checks | Better Stack |
| GitHub | Repo/CI | Free 2k min | Standard | GitLab |
| GA4/Meta | Analytics/ads | Free | Facebook attribution | PostHog |
| SSLCommerz | Payments P2 | ৳25,500 setup + 2.5% | Cards+bKash/Nagad | bKash/Nagad direct |
| Steadfast | Courier | Min ৳80 + 1% COD | Nationwide/CSV | Pathao/RedX |
| SMS aggregator | SMS P2 | ~BDT 0.40–1.50/SMS | Local | WhatsApp |
| WhatsApp Cloud API | Updates P2 | Per conversation | Open rate | SMS |

## 7. Payments

**Launch:** COD only.

| Method | Setup | Fee | Verdict |
|---|---|---:|---|
| COD | 0 | Courier ~1% + delivery | Launch |
| SSLCommerz | **৳25,500** | **2.5%** (3.5% Amex) | Phase 2 for breadth |
| bKash Merchant | Varies | ~1.85% (verify) | Phase 2 if wallet-first |
| Nagad Merchant | Varies | ~1.5–2% (verify) | Phase 2 if demand |
| Manual bKash advance | 0 | 0% | Phase 2 high-risk filter |

Start KYC early if online payments are planned. Never store card data; hosted checkout only.

## 8. Couriers

| Courier | Notes |
|---|---|
| Steadfast | Min ৳80, 1% COD (verified); nationwide; CSV/API |
| Pathao | Strong API; verify rates |
| RedX | API; verify coverage/rates |

Launch: manual/CSV to one provider. Build a `CourierAdapter` interface; Phase 2 implements one provider. Store courier name/tracking on order; P2 shipments table/webhooks.

## 9. SMS/WhatsApp

Not at launch. Add after volume/repeat demand:
- Local SMS aggregator for confirmed/shipped.
- WhatsApp Cloud API for updates/support.
- OTP not required; manual call is the anti-fraud layer.
- Pricing varies; verify.

## 10. Meta

- Business Manager, Page, ad account access.
- Domain verification TXT.
- Pixel base + events; CAPI token server-side.
- `Lead` on placed; `Purchase` on Confirmed; same `event_id` for dedupe.
- Hash PII; consent.
- Test with Events Manager and Sharing Debugger.
- `facebookexternalhit` allowed.

## 11. Vendor risk rules

- Every vendor: owner, purpose, cost, exit path.
- Least-privilege keys per environment.
- Review pricing/limits quarterly.
- Email fallback (Resend → SES) and hosting fallback documented.
- No single personal account owns critical assets.
