import { hasPermission, type StaffRole } from "@/modules/auth/permissions";

export type AdminNavLink = {
  href: string;
  label: string;
  allowed: boolean;
};

export const ADMIN_NAV_ITEMS: ReadonlyArray<{
  href: string;
  label: string;
  permission: Parameters<typeof hasPermission>[1] | null;
}> = [
  { href: "/admin", label: "Dashboard", permission: null },
  { href: "/admin/orders", label: "Orders", permission: "orders.view" },
  { href: "/admin/products", label: "Products", permission: "products.view" },
  { href: "/admin/delivery", label: "Delivery", permission: "delivery.view" },
  { href: "/admin/inventory", label: "Inventory", permission: "inventory.view" },
  { href: "/admin/categories", label: "Categories", permission: "categories.manage" },
  { href: "/admin/reports", label: "Reports", permission: "reports.view" },
  { href: "/admin/emails", label: "Emails", permission: "emails.manage" },
  { href: "/admin/settings", label: "Settings", permission: "settings.manage" },
  { href: "/admin/staff", label: "Staff", permission: "staff.manage" },
];

export function getAdminNavLinks(role: StaffRole): AdminNavLink[] {
  return ADMIN_NAV_ITEMS.map((item) => ({
    href: item.href,
    label: item.label,
    allowed: item.permission === null || hasPermission(role, item.permission),
  })).filter((item) => item.allowed);
}

export function isAdminNavActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
