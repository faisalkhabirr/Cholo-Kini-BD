# WP20 — staff UAT pack

Purpose: prove that staff can run the store without a developer. This is the
Gate 2 UAT sign-off, not a second round of engineering QA — `pnpm test`,
k6, Lighthouse, and the security checks already happened in WP16–WP18.

Environment: `https://staging.threecartbd.shop` (noindex). **Never** do UAT
against production, and never use a real customer's name, phone, or address.

Who: one **Manager** drives. The **Owner** observes and fixes access problems.
A **Worker** account is needed for the scope checks.

Time: about 3.5 hours, best split over two sessions. Section C is the core.

---

## 0. Ground rules

- Place orders through the real storefront, on mobile and on desktop.
- Customer names: `UAT Test 01` … `UAT Test 20`.
- Phones: `01700000001` … `01700000020`. Never a real number.
- Email: an inbox you control, using plus-addressing
  (`you+uat01@example.com`). Resend only delivers to verified recipients
  until the sending domain is verified, so a made-up address will show
  `failed` in the email log — that is not a bug.
- Addresses: use a real, reachable address for the office (couriers need it
  during the pilot), or a clearly marked test address.
- Before starting: `/api/health` shows `db: ok`; you are logged in as Owner
  with TOTP; one product has at least 10 units available and is published.
- Record every failure in section H with the order number and a screenshot.

---

## A. Access and roles — 15 min

- [ ] Log in as Owner on a laptop and on a phone; both ask for TOTP.
- [ ] Log out on one device; the other session stays valid.
- [ ] Invite a Manager. The invite link opens `/admin/accept-invite#token=…` (the page strips the token from the address bar), sets a
      password, and forces TOTP setup on first login.
- [ ] Invite a Worker. The Worker sees only fulfilment states
      (`confirmed`, `ready`, `shipped`, `delivered`, `failed`, `returned`,
      `expired`) — **not** `pending` or `contacted`, and no customer phone in
      the list for those hidden states.
- [ ] Change the Worker to Moderator; the Worker's open session is revoked and
      the Worker is asked to sign in again.
- [ ] Try to remove or demote the last active Owner: the action is refused.
- [ ] As Manager, `/admin/staff` is not reachable (hidden **and** refused by
      the API if opened directly).

Expected: every refusal is a clear message, not a blank page or a 500.

---

## B. Catalogue — 30 min

- [ ] Create a product with 5 images, 2 variants, price, stock, category,
      SEO title/description, alt text on every image. Save as draft.
- [ ] Preview it: draft products are **not** reachable on the storefront.
- [ ] Reorder the images, set a different primary, edit an alt text, save,
      reload. The PDP shows the new order and primary.
- [ ] Publish. The product appears in `/shop`, in search, and on its category
      page. Add it to the home page if a featured slot is used.
- [ ] Upload checks: a 9 MB JPEG and a `.svg` are both refused with a clear
      message; a normal 2 MB JPEG succeeds.
- [ ] Archive the product. It disappears from the storefront but stays in the
      admin list with its order history intact.
- [ ] Create a category, move a product into it, then try to delete a category
      that still has products — the delete is refused.

Expected: no upload ever shows a broken image; no draft leaks publicly.

---

## C. Order lifecycle — 60 min (core)

Place these six orders first, then work them. Use one variant whose available
stock you record before you start (`/admin/inventory`).

| # | Path | What it proves |
|---|---|---|
| O1 | pending → contacted → confirmed → ready → shipped → delivered | happy path, all six emails/states |
| O2 | pending → cancelled (reason: `customer unreachable`) | pending reservation released |
| O3 | pending → contacted → confirmed → cancelled (reason: `duplicate order`) | confirmed reservation released, ship_by cleared |
| O4 | confirmed → ready → shipped → failed → returned **sellable** | stock deducted at ship, returned to shelf |
| O5 | confirmed → ready → shipped → returned **damaged** | stock stays deducted |
| O6 | confirmed → ready → shipped → delivered → returned **sellable** | delivered order can be returned; shelf restored |

For each order:

- [ ] Place it on the storefront. The confirmation page shows the order number
      and the server-computed total. Compare the delivery fee with the district
      you chose.
- [ ] `/admin/orders` shows it in **Pending** within a few seconds without a
      manual refresh.
- [ ] Open it, add a note, then call/pretend to call and move it to
      **Contacted**.
- [ ] Confirm it. A dispatch deadline (`ship_by`) 72 hours out appears.
- [ ] Illegal moves are refused, for example **Pending → Shipped**.
- [ ] Ship it with a courier name. The delivery queue and manifest include it.
- [ ] The timeline shows one entry per transition with your name and the time
      in Asia/Dhaka.
- [ ] On O1 (still `pending` or `contacted`), click **Edit customer details**,
      correct the phone and change the district, give a reason, and save. The
      page shows the new phone and address, the delivery fee and total change
      to the new district's rate, and the timeline gains a **Customer details
      updated** entry with your name.
- [ ] Reload the page and confirm the change persisted. Then try to edit an
      order that is already `shipped`: the button is gone, so use `curl` with
      the old version to confirm the API refuses it (409).
- [ ] The stock projection matches the expected deltas in the table below.

Expected stock effect, where `q` is the quantity ordered:

| Action | on_hand | reserved | available |
|---|---|---|---|
| Placed | — | `+q` | `−q` |
| Confirmed / Ready | — | — | — |
| Shipped | `−q` | `−q` | — |
| Cancelled before ship | — | `−q` | `+q` |
| Delivered | — | — | — |
| Returned sellable | `+q` | — | `+q` |
| Returned damaged | — | — | — |
| Failed | — | — | — |

The ledger at `/admin/inventory/<variant>` must show one row per stock change
with a reason; the projection must equal the sum of those rows.

### Volume orders — 20 min

- [ ] Place 14 more orders (O7–O20) with the same address and different test
      names. Leave 2 pending, confirm 12.
- [ ] Confirm that `/admin/orders` pagination, status filters, and the phone
      search (`01700000007`) all find the right rows.
- [ ] Bulk-ship 4 of the confirmed orders from `/admin/delivery`; mark 2
      delivered, 1 failed, 1 returned.
- [ ] You now have 20 orders across every live state. Keep them — sections
      E, F, and G use them.

### 72-hour expiry — optional, needs database access

There is no time-travel button. The rule is covered by
`tests/integration/orders-expiry.test.ts` (expiry, T-12h alert, one
extension). To see it live on staging, in the Coolify PostgreSQL terminal:

```sql
update orders set ship_by = now() - interval '1 minute'
where status = 'confirmed' and order_number = 'TC-...';
```

Within 5 minutes the worker expires it, releases the reservation, and writes
`SHIP_DEADLINE_EXCEEDED`. Do this on staging only, on an order you created.

---

## D. Inventory — 20 min

- [ ] Restock a variant by `+10` with a reason. The storefront flips to
      **In Stock** if it was out.
- [ ] Adjust by `−1` with reason `damaged in storage`. The ledger shows the
      delta, not a new total.
- [ ] An adjustment with no reason is refused.
- [ ] Set a variant's available stock to 0 by selling it out. The PDP shows
      **Out of Stock** and checkout refuses the line. **No number is ever
      shown** on the storefront, in the HTML source, or in the JSON.
- [ ] Low-stock appears on `/admin/reports` at the configured threshold.
- [ ] A Worker cannot open `/admin/inventory` adjustments (view only, if any).

---

## E. Delivery and CSV — 20 min

- [ ] `/admin/delivery` lists confirmed/ready orders with name, phone, area,
      COD amount, and item count.
- [ ] Export CSV for the shipped window. Open it in Excel and in Google
      Sheets: UTF-8 Bangla names and addresses are readable, phone numbers keep
      their leading zero, one row per order.
- [ ] The manifest (`/admin/delivery/manifest`) prints on A4 without cutting
      the address or the COD amount.
- [ ] Exporting writes an audit row (`/admin` activity or `audit_log`).

---

## F. Email — 10 min

- [ ] `/admin/emails` shows one confirmation row per confirmed order with
      status `sent` or `failed` and the recipient.
- [ ] Open a confirmation email on a phone: order number, items, total,
      delivery address, and the confirmation link all render; the link opens
      the order without a login.
- [ ] Shipped and delivered orders produce their own email rows.
- [ ] Resend a failed row; it moves to `sent` and does not duplicate.
- [ ] A bounced address (use `bounce@simulator.amazonses.com`-style if Resend
      accepts it) is suppressed and never retried forever.

If Resend shows `failed` for every row, stop and check the domain verification
in Resend before treating it as an app bug.

---

## G. Reports reconcile — 15 min

- [ ] `/admin/reports` for today shows Orders created, Confirmed, Delivered,
      Cancellation rate, the daily chart, top products, cancellations, and low
      stock.
- [ ] Compare with a direct read-only query on staging:

```sql
select
  count(*) filter (where created_at >= current_date) as created,
  count(*) filter (where confirmed_at >= current_date) as confirmed,
  count(*) filter (where delivered_at >= current_date) as delivered,
  count(*) filter (where status = 'cancelled' and updated_at >= current_date) as cancelled
from orders;
```

- [ ] Counts match what you recorded in section C. Money is shown in BDT and
      nothing is off by a factor of 100.
- [ ] Change the date range; the numbers follow the range and the Dhaka day
      boundary, not UTC.

Small differences are acceptable only if you can explain them (for example an
order confirmed at 23:59 Dhaka). Unexplained differences are a blocker.

---

## H. Mobile, realtime, and resilience — 20 min

- [ ] Use the storefront on a 360 px phone over mobile data: no horizontal
      scroll, tap targets are comfortable, the cart drawer works, checkout
      completes.
- [ ] Open `/admin/orders` in two browser tabs. Change a status in one; the
      other updates within a few seconds without a refresh. DevTools →
      Network → `events` shows a stream with heartbeats and reconnect.
- [ ] Put the phone in airplane mode for 30 seconds during checkout; the form
      shows a clear error and retrying does not create a duplicate order.
- [ ] Restart the worker in Coolify. Logs show the four schedules (email 1 min,
      expiry 5 min, alerts 15 min, reconcile 20:00 UTC) and no restart loop.
- [ ] Reload `/api/health` after the restart; `db` stays `ok`.

---

## I. Known limitations (do not report as bugs)

| Limitation | Why |
|---|---|
| No way to edit a customer's address after the order is placed | Not implemented yet; see the blocker below |
| Expiry cannot be triggered from the UI | Proven by integration test; the query in section C is the staging drill |
| No error aggregation (Sentry) | New dependency, needs an ADR |
| Lab LCP on a PDP is above 2.5 s | Simulated Slow 4G; field p75 needs RUM |
| `noindex` on staging | Intentional |
| Resend delivers only to verified recipients while the domain is unverified | Expected; the email log still records the attempt |

**Correction step:** the order detail page now has **Edit customer details**
for orders that have not shipped. It is part of section C, not a limitation.
The delivery fee is recalculated from the district and the change appears in
the timeline and the audit log. After shipping, the order is read-only so the
parcel and the manifest cannot diverge.

---

## J. Sign-off

Complete only when every box in A–H is checked or explicitly waived.

| Field | Value |
|---|---|
| Date | |
| Manager (name) | |
| Owner (name) | |
| Orders used | O1–O20, order numbers recorded |
| Failures found | |
| Blockers open | |
| Can staff operate without the developer? | yes / no |
| Waived items and why | |

Owner sign-off: ____________________  Date: __________

Manager sign-off: __________________  Date: __________

Attach: the CSV export, a screenshot of the reports page, and the order
numbers used. Store them with the launch records.
