import type { OrderStatus } from "@/modules/orders/state-machine";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: "Pending",
  contacted: "Contacted",
  confirmed: "Confirmed",
  ready: "Ready",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Failed",
  returned: "Returned",
  expired: "Expired",
};

const STYLES: Record<OrderStatus, string> = {
  pending: "border-accent/40 bg-accent/5 text-accent",
  contacted: "border-line bg-sand text-ink/70",
  confirmed: "border-success/40 bg-success/5 text-success",
  ready: "border-success/50 bg-success/10 text-success",
  shipped: "border-ink/25 bg-surface text-ink",
  delivered: "border-success bg-success/10 text-success",
  cancelled: "border-danger/30 bg-danger/5 text-danger",
  failed: "border-danger/30 bg-danger/5 text-danger",
  returned: "border-line bg-sand text-ink/60",
  expired: "border-line bg-sand text-ink/60",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${STYLES[status]}`}
    >
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}
