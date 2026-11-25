import Link from "next/link";
import { LogoutButton } from "@/components/admin/logout-button";
import { hasPermission, ROLE_LABELS } from "@/modules/auth/permissions";
import { requireCurrentUser } from "@/modules/auth/server";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const user = await requireCurrentUser();

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
        Staff portal
      </p>
      <h1 className="mt-3 font-display text-4xl">Authentication is working</h1>
      <p className="mt-4 text-ink/70">
        Signed in as <strong>{user.name}</strong> ({ROLE_LABELS[user.role]}).
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {hasPermission(user.role, "products.view") ? (
          <Link
            href="/admin/products"
            className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
          >
            <p className="font-medium">Products</p>
            <p className="mt-1 text-sm text-ink/55">Catalogue, variants, images, publishing.</p>
          </Link>
        ) : null}
        {hasPermission(user.role, "categories.manage") ? (
          <Link
            href="/admin/categories"
            className="rounded-xl border border-line bg-surface p-5 hover:border-accent"
          >
            <p className="font-medium">Categories</p>
            <p className="mt-1 text-sm text-ink/55">Organise the catalogue.</p>
          </Link>
        ) : null}
      </div>

      <div className="mt-8 rounded-xl border border-line bg-surface p-6">
        <p className="text-sm text-ink/60">
          Order queue, inventory, delivery, and reports arrive in WP9+. This page
          proves the session guard and catalogue entry points.
        </p>
        <div className="mt-6">
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
