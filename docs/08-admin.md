# 08. Admin portal plan

**Implemented in WP9–WP20:** shell/navigation, dashboard counts, order queue and detail, role-aware transitions, notes, audit timeline, packing-slip print, SSE status/live refresh, customer-detail correction before shipping, inventory list/detail/ledger, delta adjustments, ship-by extension, delivery queue by district, manifest, CSV export, bulk shipping, email outbox log/requeue, operational reports with role limits, and Owner-only staff management. Deferred: settings/audit-log UI.

## 1. Shell and navigation

- Route group `/admin`, separate layout.
- Desktop: left sidebar + top bar. Mobile: drawer/bottom nav + sticky action bars.
- Sidebar filtered by permission: Dashboard, Orders, Delivery, Products, Categories, Inventory, Reports, Staff, Audit, Settings, Banners, Emails.
- Top bar: store link, new-order badge, SSE status, user menu.
- Global “new order” toast + optional sound; browser notification if allowed.
- SSE connection status: live/reconnecting/offline; manual refresh.
- Every destructive action uses a dialog that states the consequence.
- Every mutation shows a toast and updates the timeline without a reload.

## 2. Screens

| Screen | Key features | UX notes |
|---|---|---|
| **Login** | Email/password → TOTP; forgot password; lockout | No public signup; generic errors |
| **Dashboard** | Today’s orders, pending, confirmed/delivered revenue, low stock, recent | Worker sees fulfilment metrics only |
| **Orders** | Tabs: All, Pending, Contacted, Confirmed, Ready, Shipped, Delivered, Cancelled, Expired, Failed, Returned; search by order/phone/name; date range; cursor pagination | New-order highlight; SSE updates; sticky filters |
| **Order detail** | Click-to-call, copy phone, address, map link, items, totals, timeline, notes, audit, actions, print | Sticky mobile action bar; legal next states only |
| **Delivery** | Confirmed/Ready grouped by district; select; print manifest; export CSV; mark handed to courier | Show COD amount and landmark/notes |
| **Products** | Image, name, SKU, price, available/on-hand, status, category; filters; archive | Worker read-only; Add product Owner/Manager |
| **Product editor** | Tabs: Basic, Media, Variants & pricing, Inventory, SEO, Preview; draft/publish | Validate before publish; “View on store” |
| **Image uploader** | Drag/drop, progress, reorder, alt text, primary, delete, variant association | Max 10 × 8 MB; per-file errors |
| **Categories** | Tree/list, create/edit, image, order, active, SEO | Prevent delete with products |
| **Inventory** | SKU, product, variant, on hand, reserved, available, threshold, updated; low-stock filter | Never expose to customers |
| **Stock history** | Ledger: type, qty, deltas, reason, order, actor, time; adjust dialog | Positive Worker; negative Owner/Manager |
| **Reports** | Date range; orders/day; confirmed vs delivered revenue; top products; cancellations; low stock; CSV | Define revenue on screen |
| **Staff** | List, create with one-time temporary password, invite by link, change role, activate/deactivate, reset password/2FA/sessions, audit log | Owner only; last-owner + self-protection; forced password change then 2FA at first sign in |
| **Audit log** | Filter actor/entity/action/date; before/after diff | Read-only |
| **Settings** | Store info, delivery fees/free-over, TTLs, max qty, thresholds, flags, Meta/GA IDs | Audited; secrets masked |
| **Banners** | CRUD, desktop/mobile image, link, schedule, reorder, active | Max 3 active; preview |
| **Emails** | Outbox status, template, recipient, attempts, last error, resend | Bounced email warning on order |
| **Accept invite** | Set password + 2FA | Single-use token, 48h |

## 3. Order detail (most important screen)

Desktop two columns.

**Left:**
- Order number, status badge, created time, source/UTM, copy link.
- Customer card: name, click-to-call phone, email with bounce badge, full address, landmark, customer note.
- Edit customer details (name, phone, email, division/district/thana, area, address, landmark, postcode) while the order is `pending`, `contacted`, `confirmed`, or `ready`. A reason is required; the delivery fee is recalculated from the district; the change appears in the timeline and the audit log.
- Items table: image, name, variant, SKU, qty, unit price, line total.
- Totals: subtotal, discount, delivery, total, payment method/status.
- Timeline: status changes with actor/time/note.
- Notes: add/pin.
- Action bar: Call, Confirm, Cancel, Ready, Ship, Delivered, Failed, Return — only legal actions for role/state.
- `ship_by` countdown for confirmed/ready.

**Right:**
- Courier card: courier name, tracking code, tracking link.
- Customer history: previous orders by phone, cancellations.
- Audit: who viewed/edited/exported (Owner only).

**Mobile:** single column; sticky bottom bar with primary next action + overflow; large Call button.

**Guardrails:**
- Confirm summary: “This will lock 2 units and email rahim@example.com.”
- Cancel requires reason; explains release.
- Return requires sellable/damaged; explains restock.
- Double-click safe; API idempotent.
- Stale version: “Updated by X — refresh.”
- Shipping requires courier name; tracking optional at launch.

## 4. Product editor

Tabs:

1. **Basic:** name, slug, category, brand, short description, description, featured, status.
2. **Media:** upload/reorder, primary, alt, variant association, preview.
3. **Variants & pricing:** SKU, title, options, price, compare-at, cost (Owner/Manager), weight, active, order.
4. **Inventory:** on hand/reserved/available, threshold, adjust link.
5. **SEO:** title, description, slug, OG preview.
6. **Preview:** storefront link (draft preview requires auth).

Publish validation: name, slug, category, at least one active variant, price > 0, at least one image, stock/inventory row.

## 5. Inventory UX

- Table columns: SKU, product, variant, on hand, reserved, available, threshold, updated.
- Low-stock filter; search by SKU/name.
- Adjust dialog: delta (+/−), reason, type (restock/adjustment), preview new values.
- Negative delta that would violate `on_hand >= reserved` is rejected with a clear message.
- History drawer: ledger rows with order/actor/reason.
- CSV export Phase 2; no “set to N.”

## 6. Delivery UX

- Group confirmed/ready by district.
- Select orders; print manifest/packing slips; export CSV with name, phone, full address, COD amount, note.
- Mark handed to courier; set courier/tracking.
- Phase 2: “Create shipment” via courier adapter; webhook status updates.

## 7. Reports

- Date range default today; max 90 days.
- Cards: orders, confirmed revenue, delivered revenue, AOV, cancellation rate.
- Chart: orders/day (created/confirmed/delivered).
- Top products by qty/revenue.
- Cancellation reasons.
- Low stock.
- CSV export.
- Revenue definition visible: confirmed pipeline vs delivered cash.

## 8. Staff and settings

- Public storefront no longer links to the staff login; `/admin` still works by direct URL and every `/admin` page is `noindex`.
- Owner-only staff page at `/admin/staff` (`staff.manage` permission).
- Create directly with a generated one-time temporary password (shown once, never emailed or logged) and role. The account must change the password at first sign in, then enroll TOTP 2FA before any admin page or API works.
- Invite by one-time link (48h) remains available; the invitee sets their own password and enrolls 2FA.
- Deactivate/reactivate maps to `users.status` `SUSPENDED`/`ACTIVE`. Role changes and deactivation revoke the target's sessions.
- Last active Owner cannot be demoted or deactivated. Nobody can change their own role or deactivate themselves; transaction-level locking serializes Owner changes.
- Reset password generates a new one-time temporary password, sets `must_change_password`, and revokes all target sessions.
- Reset 2FA clears TOTP secret/recovery codes and revokes sessions; the user must re-enroll before admin access.
- Self password reset via the staff page is blocked (use `/admin/change-password` for your own password). Owner self-recovery uses the VPS break-glass command documented in `ops/owner-recovery.md`.
- Every staff create/update/password reset/2FA reset/invite/accept is audited and visible in the Staff page audit log.
- Settings whitelist only; every change audited.
- Secrets (Resend key, R2 token, DB URL) are not editable in UI; env only.

## 9. SSE and notifications

- `GET /api/v1/admin/events`; browser `EventSource`.
- Events: `order.created`, `order.updated`, `inventory.low`, `email.failed`.
- Toast + badge; optional sound; `aria-live`.
- Reconnect with `Last-Event-ID`; heartbeat 25s; show connection state.
- Pause no polling; SSE is push. Fallback manual refresh if disconnected.
- One app node at launch; multiple nodes require Redis/pub-sub ADR.

## 10. Admin UX rules

- Tables render <1s for 1,000 orders; cursor pagination.
- Status colour + text, not colour alone.
- Timestamps Asia/Dhaka; relative on hover.
- Destructive actions require reason + confirmation.
- One toast/dialog/form-error pattern.
- Keyboard: Enter submits, Escape closes, focus trap, visible focus.
- Empty states explain what will appear.
- Errors show request id + retry; never blank.
- Permissions hide unavailable actions, but server is authority; 403 is clear.
- Mobile 360px; staff will use phones in the warehouse.
- WCAG 2.1 AA; toasts announced; charts lazy-loaded.
- No PII in browser logs/analytics.
