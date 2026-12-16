import type { ReactNode } from "react";
import { AdminHeader } from "@/components/admin/admin-header";
import { ToastProvider } from "@/components/admin/toast-provider";
import { requireCurrentUser } from "@/modules/auth/server";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireCurrentUser();
  return (
    <ToastProvider>
      <div className="min-h-screen">
        <a
          href="#admin-main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-paper"
        >
          Skip to content
        </a>
        <AdminHeader user={user} />
        <div id="admin-main" tabIndex={-1}>
          {children}
        </div>
      </div>
    </ToastProvider>
  );
}
