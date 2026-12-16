import Link from "next/link";
import { AdminEventStream } from "@/components/admin/admin-event-stream";
import { LogoutButton } from "@/components/admin/logout-button";
import {
  hasPermission,
  ROLE_LABELS,
} from "@/modules/auth/permissions";
import type { PublicUser } from "@/modules/auth/service";

export function AdminHeader({ user }: { user: PublicUser }) {
  const links = [
    { href: "/admin", label: "Dashboard", allowed: true },
    {
      href: "/admin/orders",
      label: "Orders",
      allowed: hasPermission(user.role, "orders.view"),
    },
    {
      href: "/admin/products",
      label: "Products",
      allowed: hasPermission(user.role, "products.view"),
    },
    {
      href: "/admin/delivery",
      label: "Delivery",
      allowed: hasPermission(user.role, "delivery.view"),
    },
    {
      href: "/admin/inventory",
      label: "Inventory",
      allowed: hasPermission(user.role, "inventory.view"),
    },
    {
      href: "/admin/categories",
      label: "Categories",
      allowed: hasPermission(user.role, "categories.manage"),
    },
    {
      href: "/admin/reports",
      label: "Reports",
      allowed: hasPermission(user.role, "reports.view"),
    },
    {
      href: "/admin/emails",
      label: "Emails",
      allowed: hasPermission(user.role, "emails.manage"),
    },
    {
      href: "/admin/staff",
      label: "Staff",
      allowed: hasPermission(user.role, "staff.manage"),
    },
  ].filter((link) => link.allowed);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link href="/admin" className="font-display text-xl">
          ThreeCart <span className="text-sm text-ink/60">Staff</span>
        </Link>

        <nav aria-label="Admin" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center text-ink/65 hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-3">
          <AdminEventStream />
          <span className="hidden text-xs text-ink/60 sm:inline">
            {user.name} · {ROLE_LABELS[user.role]}
          </span>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
