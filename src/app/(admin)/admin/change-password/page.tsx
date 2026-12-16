import { requireCurrentUser } from "@/modules/auth/server";
import { ChangePasswordForm } from "./change-password-form";

export default async function ChangePasswordPage() {
  const user = await requireCurrentUser({ allowIncomplete: true });

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
      <div className="w-full max-w-md">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
          ThreeCart
        </p>
        <h1 className="mt-4 font-display text-3xl sm:text-4xl">Change password</h1>
        {user.mustChangePassword ? (
          <p className="mt-2 text-sm text-ink/60">
            You signed in with a temporary password. Choose a new password to
            continue.
          </p>
        ) : (
          <p className="mt-2 text-sm text-ink/60">
            Signed in as {user.email}. Other sessions will be signed out.
          </p>
        )}
        <ChangePasswordForm twoFactorEnabled={user.twoFactorEnabled} />
      </div>
    </main>
  );
}
