import { SettingsForm } from "@/components/admin/settings-form";
import { requireCurrentPermission } from "@/modules/auth/server";
import { readCartNotice } from "@/modules/settings/service";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireCurrentPermission("settings.manage");
  const initialNotice = await readCartNotice();

  return (
    <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
        Store
      </p>
      <h1 className="mt-2 font-display text-3xl sm:text-4xl">Settings</h1>
      <p className="mt-2 text-sm text-ink/60">
        Manage customer-facing store messages.
      </p>
      <SettingsForm initialNotice={initialNotice} />
    </main>
  );
}
