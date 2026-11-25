import type { ReactNode } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { requireCurrentUser } from "@/modules/auth/server";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireCurrentUser();
  return (
    <div className="min-h-screen">
      <AdminHeader user={user} />
      {children}
    </div>
  );
}
