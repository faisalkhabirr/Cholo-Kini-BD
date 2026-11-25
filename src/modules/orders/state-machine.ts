import {
  hasPermission,
  type Permission,
  type StaffRole,
} from "@/modules/auth/permissions";

export const ORDER_STATUSES = [
  "pending",
  "contacted",
  "confirmed",
  "ready",
  "shipped",
  "delivered",
  "cancelled",
  "failed",
  "returned",
  "expired",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const FULFILMENT_STATUSES = [
  "confirmed",
  "ready",
  "shipped",
  "delivered",
  "failed",
  "returned",
] as const satisfies readonly OrderStatus[];

const LEGAL_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["contacted", "confirmed", "cancelled", "expired"],
  contacted: ["confirmed", "cancelled", "expired"],
  confirmed: ["ready", "cancelled", "expired"],
  ready: ["shipped", "cancelled", "expired"],
  shipped: ["delivered", "failed", "returned"],
  delivered: ["returned"],
  failed: ["returned"],
  cancelled: [],
  returned: [],
  expired: [],
};

export type TransitionRequirement =
  | "none"
  | "reason"
  | "courier"
  | "return_condition";

export type StaffTransition = {
  to: OrderStatus;
  label: string;
  permission: Permission;
  requires: TransitionRequirement;
};

const TRANSITION_LABELS: Partial<Record<OrderStatus, string>> = {
  contacted: "Mark contacted",
  confirmed: "Confirm order",
  cancelled: "Cancel order",
  expired: "Expire order",
  ready: "Mark ready",
  shipped: "Mark shipped",
  delivered: "Mark delivered",
  failed: "Mark failed",
  returned: "Mark returned",
};

const TRANSITION_REQUIREMENTS: Partial<Record<OrderStatus, TransitionRequirement>> = {
  cancelled: "reason",
  failed: "reason",
  shipped: "courier",
  returned: "return_condition",
  expired: "reason",
};

export function isLegalTransition(from: OrderStatus, to: OrderStatus): boolean {
  return LEGAL_TRANSITIONS[from].includes(to);
}

export function requiredPermissionForTransition(
  from: OrderStatus,
  to: OrderStatus,
): Permission | null {
  if (to === "contacted" && from === "pending") return "orders.contact";
  if (to === "confirmed" && (from === "pending" || from === "contacted")) {
    return "orders.confirm";
  }
  if (to === "cancelled") {
    return from === "pending" || from === "contacted"
      ? "orders.cancel_pending"
      : "orders.cancel_confirmed";
  }
  if (to === "ready" || to === "shipped" || to === "delivered" || to === "failed") {
    return "orders.fulfil";
  }
  if (to === "returned") return "orders.return";
  if (to === "expired") {
    return from === "confirmed" || from === "ready"
      ? "orders.cancel_confirmed"
      : null;
  }
  return null;
}

export function allowedStaffTransitions(
  role: StaffRole,
  from: OrderStatus,
): StaffTransition[] {
  const transitions: StaffTransition[] = [];

  for (const to of LEGAL_TRANSITIONS[from]) {
    const permission = requiredPermissionForTransition(from, to);
    if (!permission || !hasPermission(role, permission)) continue;
    transitions.push({
      to,
      label: TRANSITION_LABELS[to] ?? to,
      permission,
      requires: TRANSITION_REQUIREMENTS[to] ?? "none",
    });
  }

  return transitions;
}

export function workerCanViewStatus(status: OrderStatus): boolean {
  return (FULFILMENT_STATUSES as readonly string[]).includes(status);
}
