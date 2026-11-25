import type { ReactNode } from "react";
import { requireCurrentUser } from "@/modules/auth/server";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireCurrentUser();
  return <>{children}</>;
}
