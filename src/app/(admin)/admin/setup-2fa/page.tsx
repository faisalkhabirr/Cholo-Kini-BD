import { redirect } from "next/navigation";
import { requireCurrentUser } from "@/modules/auth/server";
import { SetupTwoFactorForm } from "./setup-two-factor-form";

export default async function SetupTwoFactorPage() {
  const user = await requireCurrentUser({ allowIncomplete: true });
  if (user.mustChangePassword) {
    redirect("/admin/change-password");
  }
  if (user.twoFactorEnabled) {
    redirect("/admin");
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 sm:py-16">
      <div className="w-full max-w-md">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
          ThreeCart
        </p>
        <h1 className="mt-4 font-display text-3xl sm:text-4xl">Set up two-factor authentication</h1>
        <SetupTwoFactorForm />
      </div>
    </main>
  );
}
