import { AcceptInviteForm } from "./accept-invite-form";

export default async function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
          Cholo Kini
        </p>
        <h1 className="mt-4 font-display text-4xl">Set up your staff account</h1>
        <p className="mt-2 text-sm text-ink/60">
          Use the one-time link from the Owner. You will set a password and scan a
          two-factor QR code.
        </p>
        <AcceptInviteForm token={token ?? ""} />
      </div>
    </main>
  );
}
