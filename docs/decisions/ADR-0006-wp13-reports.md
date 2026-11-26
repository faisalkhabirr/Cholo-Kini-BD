# ADR-0006: Report periods and revenue definitions

- **Status:** Accepted
- **Date:** 2026-11-26
- **Work package:** WP13 — reports

## Context

Reports must reconcile with SQL and be unambiguous about what “revenue” means.
Orders move through pending, confirmed, shipped, delivered, cancelled, and
returned states, and timestamps can fall in different reporting days.

## Decision

1. **Dhaka calendar days.** A report period is a range of `YYYY-MM-DD` dates in
   Asia/Dhaka. `start` is `00:00+06:00`; `endExclusive` is the next day at the
   same offset. Default is today, maximum 90 days.
2. **Created count** uses `orders.created_at` in the period.
3. **Confirmed count** uses `orders.confirmed_at` in the period. Orders confirmed
   and later cancelled still count as confirmed events.
4. **Delivered count** uses `orders.delivered_at` in the period.
5. **Cancellation count** uses `orders.cancelled_at` in the period.
6. **Cancellation rate** uses cancelled orders *created* in the period divided by
   all orders created in the period, so a cancellation from an older cohort does
   not create a >100% rate.
7. **Confirmed pipeline** sums `total_minor` for orders confirmed in the period
   whose current status is confirmed, ready, shipped, or delivered. It is
   pipeline value, not cash collected.
8. **Delivered cash** sums `total_minor` for orders delivered in the period whose
   current status is still delivered. Later returns are excluded.
9. **AOV** is delivered cash divided by delivered orders still in delivered
   status.
10. **Top products** use non-cancelled/non-expired order items from orders created
    in the period; returned orders remain in the historical product demand view.
11. **Moderator** gets reported order counts only. Revenue, product, cancellation
    reason, and low-stock sections require Manager/Owner (`reports.view` remains
    the endpoint guard; the service strips restricted fields for Moderator).
12. **CSV** contains the same data the caller is allowed to see, with no customer
    PII.

## Consequences

- Report totals can be verified with direct SQL using the same timestamp
  definitions.
- The “confirmed pipeline” and “delivered cash” cards are not the same measure;
  their definitions are printed on the page.
- Reports are read-only and do not write audit rows.
- There is no scheduled report email or export archive at launch.
