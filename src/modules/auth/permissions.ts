export const PERMISSIONS = [
  "admin.access",
  "dashboard.view",
  "orders.view",
  "orders.notes",
  "orders.contact",
  "orders.confirm",
  "orders.cancel_pending",
  "orders.fulfil",
  "orders.cancel_confirmed",
  "orders.return",
  "orders.edit_customer",
  "orders.resend_email",
  "orders.extend_ship_by",
  "orders.export",
  "delivery.view",
  "delivery.export",
  "products.view",
  "products.manage",
  "products.images",
  "categories.manage",
  "banners.manage",
  "inventory.view",
  "inventory.restock",
  "inventory.adjust",
  "reports.view",
  "staff.manage",
  "settings.manage",
  "audit.view",
  "emails.manage",
  "payments.manage",
  "refunds.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type StaffRole = "OWNER" | "MANAGER" | "MODERATOR" | "WORKER";

const OWNER: ReadonlySet<Permission> = new Set(PERMISSIONS);

const MANAGER: ReadonlySet<Permission> = new Set([
  "admin.access",
  "dashboard.view",
  "orders.view",
  "orders.notes",
  "orders.contact",
  "orders.confirm",
  "orders.cancel_pending",
  "orders.fulfil",
  "orders.cancel_confirmed",
  "orders.return",
  "orders.edit_customer",
  "orders.resend_email",
  "orders.extend_ship_by",
  "orders.export",
  "delivery.view",
  "delivery.export",
  "products.view",
  "products.manage",
  "products.images",
  "categories.manage",
  "banners.manage",
  "inventory.view",
  "inventory.restock",
  "inventory.adjust",
  "reports.view",
  "emails.manage",
  "payments.manage",
  "refunds.manage",
]);

const MODERATOR: ReadonlySet<Permission> = new Set([
  "admin.access",
  "dashboard.view",
  "orders.view",
  "orders.notes",
  "orders.contact",
  "orders.confirm",
  "orders.cancel_pending",
  "orders.edit_customer",
  "orders.resend_email",
  "delivery.view",
  "products.view",
  "inventory.view",
  "reports.view",
]);

const WORKER: ReadonlySet<Permission> = new Set([
  "admin.access",
  "orders.view",
  "orders.notes",
  "orders.fulfil",
  "orders.export",
  "delivery.view",
  "delivery.export",
  "products.view",
  "products.images",
  "inventory.view",
  "inventory.restock",
]);

export const ROLE_PERMISSIONS: Record<StaffRole, ReadonlySet<Permission>> = {
  OWNER,
  MANAGER,
  MODERATOR,
  WORKER,
};

export const ROLE_LABELS: Record<StaffRole, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  MODERATOR: "Moderator",
  WORKER: "Worker",
};

export function hasPermission(role: StaffRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}
