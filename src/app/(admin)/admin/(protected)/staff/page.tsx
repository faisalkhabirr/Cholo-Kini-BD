import { StaffManager } from "@/components/admin/staff-manager";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listStaffAccounts, listStaffAudit } from "@/modules/auth/service";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const user = await requireCurrentPermission("staff.manage");
  const [staff, audit] = await Promise.all([
    listStaffAccounts(user),
    listStaffAudit(user),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
        Admin
      </p>
      <h1 className="mt-2 font-display text-3xl sm:text-4xl">Staff</h1>
      <p className="mt-2 max-w-2xl text-sm text-ink/60">
        Create accounts, change roles, deactivate access and reset passwords or
        two-factor authentication. Every change is recorded in the audit log.
      </p>
      <div className="mt-8">
        <StaffManager
          currentUserId={user.id}
          initialStaff={staff.map((member) => ({
            ...member,
            lastLoginAt: member.lastLoginAt ? member.lastLoginAt.toISOString() : null,
            createdAt: member.createdAt.toISOString(),
          }))}
          initialAudit={audit.map((entry) => ({
            ...entry,
            createdAt: entry.createdAt.toISOString(),
          }))}
        />
      </div>
    </main>
  );
}
