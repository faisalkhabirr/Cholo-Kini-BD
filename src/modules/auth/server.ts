import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "./constants";
import { hasPermission, type Permission } from "./permissions";
import { getSessionUser, type PublicUser } from "./service";

export async function getCurrentUser(): Promise<PublicUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }
  return getSessionUser(token);
}

export async function requireCurrentUser(
  options: { allowIncomplete?: boolean } = {},
): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/admin/login");
  }
  if (!options.allowIncomplete) {
    if (user.mustChangePassword) {
      redirect("/admin/change-password");
    }
    if (!user.twoFactorEnabled) {
      redirect("/admin/setup-2fa");
    }
  }
  return user;
}

export async function requireCurrentPermission(
  permission: Permission,
): Promise<PublicUser> {
  const user = await requireCurrentUser();
  if (!hasPermission(user.role, permission)) {
    redirect("/admin");
  }
  return user;
}
