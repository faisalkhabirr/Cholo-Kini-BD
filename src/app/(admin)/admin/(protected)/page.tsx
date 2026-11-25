import { LogoutButton } from "@/components/admin/logout-button";
import { ROLE_LABELS } from "@/modules/auth/permissions";
import { requireCurrentUser } from "@/modules/auth/server";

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
      <div className="mt-8 rounded-xl border border-line bg-surface p-6">
        <p className="text-sm text-ink/60">
          The real admin shell, order queue, and product tools arrive in WP9+. This
          page exists to prove the session guard.
        </p>
        <div className="mt-6">
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
