"use client";

import { useState } from "react";

type StaffRole = "OWNER" | "MANAGER" | "MODERATOR" | "WORKER";

type StaffRow = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  status: "INVITED" | "ACTIVE" | "SUSPENDED";
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
};

type AuditRow = {
  id: number;
  action: string;
  entityId: string;
  actorName: string | null;
  actorRole: StaffRole | null;
  after: Record<string, unknown> | null;
  createdAt: string;
};

const ROLE_OPTIONS: Array<{ value: StaffRole; label: string }> = [
  { value: "OWNER", label: "Admin (Owner)" },
  { value: "MANAGER", label: "Manager" },
  { value: "MODERATOR", label: "Moderator" },
  { value: "WORKER", label: "Worker" },
];

function roleLabel(role: StaffRole): string {
  return ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role;
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-BD", { timeZone: "Asia/Dhaka" });
  } catch {
    return iso;
  }
}

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as
    | { detail?: string; title?: string }
    | null;
  return body?.detail ?? body?.title ?? "Request failed.";
}

function auditSummary(entry: AuditRow): string {
  const after = entry.after ?? {};
  const email = typeof after.email === "string" ? after.email : null;
  if (entry.action === "staff.updated") {
    const role = typeof after.role === "string" ? roleLabel(after.role as StaffRole) : null;
    const status = typeof after.status === "string" ? after.status : null;
    return [role, status].filter(Boolean).join(" · ") || entry.entityId;
  }
  if (email) return email;
  return entry.entityId;
}

export function StaffManager({
  currentUserId,
  initialStaff,
  initialAudit,
}: {
  currentUserId: string;
  initialStaff: StaffRow[];
  initialAudit: AuditRow[];
}) {
  const [staff, setStaff] = useState(initialStaff);
  const [audit, setAudit] = useState(initialAudit);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("MODERATOR");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffRole>("MANAGER");
  const [inviteLink, setInviteLink] = useState<{
    url: string;
    email: string;
    expiresAt: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [secret, setSecret] = useState<{
    title: string;
    email: string;
    password: string;
  } | null>(null);

  async function refresh() {
    const response = await fetch("/api/v1/admin/staff", { cache: "no-store" });
    if (!response.ok) return;
    const body = (await response.json()) as {
      data?: { staff?: StaffRow[]; audit?: AuditRow[] };
    };
    if (body.data?.staff) setStaff(body.data.staff);
    if (body.data?.audit) setAudit(body.data.audit);
  }

  async function createStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, role }),
      });
      const body = (await response.json().catch(() => null)) as
        | {
            data?: {
              user?: { email: string };
              temporaryPassword?: string;
            };
            detail?: string;
          }
        | null;
      if (!response.ok || !body?.data?.temporaryPassword) {
        setError(body?.detail ?? "Could not create the staff account.");
        return;
      }
      setSecret({
        title: "Account created",
        email: body.data.user?.email ?? email,
        password: body.data.temporaryPassword,
      });
      setName("");
      setEmail("");
      setRole("MODERATOR");
      setNotice("Staff account created.");
      await refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function inviteStaff(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      const body = (await response.json().catch(() => null)) as
        | {
            data?: { inviteUrl?: string; expiresAt?: string };
            detail?: string;
          }
        | null;
      if (!response.ok || !body?.data?.inviteUrl) {
        setError(body?.detail ?? "Could not create the invitation.");
        return;
      }
      setInviteLink({
        url: body.data.inviteUrl,
        email: inviteEmail,
        expiresAt: body.data.expiresAt ?? "",
      });
      setInviteEmail("");
      setNotice("Invitation link created.");
      await refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function patchStaff(
    target: StaffRow,
    patch: { role?: StaffRole; status?: "ACTIVE" | "SUSPENDED" },
    message: string,
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/staff/${target.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setNotice(message);
      await refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(target: StaffRow) {
    if (
      !window.confirm(
        `Generate a new temporary password for ${target.email}? Their sessions will be signed out.`,
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/staff/${target.id}/reset-password`, {
        method: "POST",
      });
      const body = (await response.json().catch(() => null)) as
        | { data?: { temporaryPassword?: string; user?: { email: string } }; detail?: string }
        | null;
      if (!response.ok || !body?.data?.temporaryPassword) {
        setError(body?.detail ?? "Could not reset the password.");
        return;
      }
      setSecret({
        title: "Password reset",
        email: body.data.user?.email ?? target.email,
        password: body.data.temporaryPassword,
      });
      setNotice(`Password reset for ${target.email}.`);
      await refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resetTwoFactor(target: StaffRow) {
    if (
      !window.confirm(
        `Reset two-factor authentication for ${target.email}? Their sessions will be signed out and they must enroll again.`,
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/staff/${target.id}/reset-2fa`, {
        method: "POST",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setNotice(`Two-factor authentication reset for ${target.email}.`);
      await refresh();
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">
          {notice}
        </p>
      ) : null}

      {secret ? (
        <section
          aria-label="Temporary password"
          className="rounded-xl border border-accent/40 bg-sand/40 p-5"
        >
          <h2 className="font-display text-2xl">{secret.title}</h2>
          <p className="mt-1 text-sm text-ink/70">
            Share this temporary password with <strong>{secret.email}</strong> through a
            private channel. It is shown only once and is never emailed or logged.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <code className="select-all rounded-lg border border-line bg-surface px-3 py-2 font-mono text-base">
              {secret.password}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(secret.password).catch(() => {});
              }}
              className="min-h-11 rounded-lg border border-line px-4 text-sm"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={() => setSecret(null)}
              className="min-h-11 rounded-lg bg-ink px-4 text-sm text-paper"
            >
              I have saved it
            </button>
          </div>
          <p className="mt-2 text-xs text-ink/60">
            At next sign in they must change this password and set up two-factor
            authentication.
          </p>
        </section>
      ) : null}

      {inviteLink ? (
        <section
          aria-label="Invitation link"
          className="rounded-xl border border-accent/40 bg-sand/40 p-5"
        >
          <h2 className="font-display text-2xl">Invitation link</h2>
          <p className="mt-1 text-sm text-ink/70">
            Send this one-time link to <strong>{inviteLink.email}</strong> through a private
            channel. It expires {formatWhen(inviteLink.expiresAt || null)}.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <code className="max-w-full select-all break-all rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs">
              {inviteLink.url}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(inviteLink.url).catch(() => {});
              }}
              className="min-h-11 rounded-lg border border-line px-4 text-sm"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={() => setInviteLink(null)}
              className="min-h-11 rounded-lg bg-ink px-4 text-sm text-paper"
            >
              Done
            </button>
          </div>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
          <h2 className="font-display text-2xl">Create staff account</h2>
          <p className="mt-1 text-sm text-ink/60">
            A temporary password is shown once. The account must change it and set up
            two-factor authentication at first sign in.
          </p>
          <form onSubmit={createStaff} className="mt-5 space-y-4">
            <div>
              <label htmlFor="staff-name" className="text-sm font-medium">
                Name
              </label>
              <input
                id="staff-name"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
              />
            </div>
            <div>
              <label htmlFor="staff-email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                autoComplete="off"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
              />
            </div>
            <div>
              <label htmlFor="staff-role" className="text-sm font-medium">
                Role
              </label>
              <select
                id="staff-role"
                value={role}
                onChange={(event) => setRole(event.target.value as StaffRole)}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full rounded-lg bg-ink px-4 text-sm font-medium text-paper disabled:opacity-50"
            >
              {busy ? "Working…" : "Create account"}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
          <h2 className="font-display text-2xl">Invite by link</h2>
          <p className="mt-1 text-sm text-ink/60">
            Create a one-time link valid for 48 hours. The invitee sets their own password
            and enrolls two-factor authentication before signing in.
          </p>
          <form onSubmit={inviteStaff} className="mt-5 space-y-4">
            <div>
              <label htmlFor="invite-email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="invite-email"
                type="email"
                autoComplete="off"
                required
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
              />
            </div>
            <div>
              <label htmlFor="invite-role" className="text-sm font-medium">
                Role
              </label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value as StaffRole)}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full rounded-lg border border-line px-4 text-sm font-medium disabled:opacity-50"
            >
              {busy ? "Working…" : "Create invite link"}
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-2xl">Staff accounts</h2>
        {staff.length === 0 ? (
          <p className="mt-3 text-sm text-ink/60">No staff accounts yet.</p>
        ) : (
          <>
            <div className="mt-4 space-y-3 lg:hidden">
            {staff.map((member) => {
              const isSelf = member.id === currentUserId;
              return (
                <article key={member.id} className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {member.name}
                        {isSelf ? <span className="ml-1 text-xs text-ink/60">(you)</span> : null}
                      </p>
                      <p className="break-all text-xs text-ink/60">{member.email}</p>
                    </div>
                    <span className="shrink-0 rounded-full border border-line px-2 py-1 text-xs">
                      {member.status === "ACTIVE"
                        ? "Active"
                        : member.status === "SUSPENDED"
                          ? "Deactivated"
                          : "Invited"}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`staff-role-${member.id}`} className="text-xs font-medium text-ink/60">
                        Role
                      </label>
                      <select
                        id={`staff-role-${member.id}`}
                        value={member.role}
                        disabled={busy || isSelf}
                        onChange={(event) =>
                          void patchStaff(
                            member,
                            { role: event.target.value as StaffRole },
                            `Role updated for ${member.email}.`,
                          )
                        }
                        className="mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base disabled:opacity-50"
                      >
                        {ROLE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="text-xs text-ink/60">
                      <p>2FA: {member.twoFactorEnabled ? "Enabled" : "Setup pending"}</p>
                      <p className="mt-1">Last login: {formatWhen(member.lastLoginAt)}</p>
                      {member.mustChangePassword ? (
                        <p className="mt-1">Password change pending</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || isSelf}
                      onClick={() => {
                        if (member.status === "ACTIVE") {
                          const confirmed = window.confirm(
                            `Deactivate ${member.email}? Their sessions will be signed out and they will not be able to sign in until reactivated.`,
                          );
                          if (!confirmed) return;
                        }
                        void patchStaff(
                          member,
                          { status: member.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE" },
                          member.status === "ACTIVE"
                            ? `${member.email} deactivated.`
                            : `${member.email} reactivated.`,
                        );
                      }}
                      className="min-h-11 flex-1 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
                    >
                      {member.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || isSelf}
                      onClick={() => void resetPassword(member)}
                      className="min-h-11 flex-1 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
                    >
                      Reset password
                    </button>
                    <button
                      type="button"
                      disabled={busy || isSelf}
                      onClick={() => void resetTwoFactor(member)}
                      className="min-h-11 flex-1 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
                    >
                      Reset 2FA
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <div className="mt-4 hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line text-xs uppercase tracking-wide text-ink/60">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">2FA</th>
                  <th className="py-2 pr-3">Last login</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((member) => {
                  const isSelf = member.id === currentUserId;
                  return (
                    <tr key={member.id} className="border-b border-line align-top last:border-0">
                      <td className="py-3 pr-3">
                        {member.name}
                        {isSelf ? <span className="ml-1 text-xs text-ink/60">(you)</span> : null}
                      </td>
                      <td className="break-all py-3 pr-3">{member.email}</td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`Role for ${member.email}`}
                          value={member.role}
                          disabled={busy || isSelf}
                          onChange={(event) =>
                            void patchStaff(
                              member,
                              { role: event.target.value as StaffRole },
                              `Role updated for ${member.email}.`,
                            )
                          }
                          className="min-h-11 rounded-lg border border-line bg-surface px-2 text-base disabled:opacity-50"
                        >
                          {ROLE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-3">
                        {member.status === "ACTIVE"
                          ? "Active"
                          : member.status === "SUSPENDED"
                            ? "Deactivated"
                            : "Invited"}
                        {member.mustChangePassword ? (
                          <span className="block text-xs text-ink/60">Password change pending</span>
                        ) : null}
                      </td>
                      <td className="py-3 pr-3">
                        {member.twoFactorEnabled ? "Enabled" : "Setup pending"}
                      </td>
                      <td className="py-3 pr-3 text-xs text-ink/60">
                        {formatWhen(member.lastLoginAt)}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy || isSelf}
                            onClick={() => {
                              if (member.status === "ACTIVE") {
                                const confirmed = window.confirm(
                                  `Deactivate ${member.email}? Their sessions will be signed out and they will not be able to sign in until reactivated.`,
                                );
                                if (!confirmed) return;
                              }
                              void patchStaff(
                                member,
                                {
                                  status: member.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                                },
                                member.status === "ACTIVE"
                                  ? `${member.email} deactivated.`
                                  : `${member.email} reactivated.`,
                              );
                            }}
                            className="min-h-11 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
                          >
                            {member.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
                          </button>
                          <button
                            type="button"
                            disabled={busy || isSelf}
                            onClick={() => void resetPassword(member)}
                            className="min-h-11 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
                          >
                            Reset password
                          </button>
                          <button
                            type="button"
                            disabled={busy || isSelf}
                            onClick={() => void resetTwoFactor(member)}
                            className="min-h-11 rounded-lg border border-line px-3 text-xs disabled:opacity-40"
                          >
                            Reset 2FA
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="font-display text-2xl">Staff audit log</h2>
        {audit.length === 0 ? (
          <p className="mt-3 text-sm text-ink/60">No staff changes recorded yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line text-sm">
            {audit.map((entry) => (
              <li key={entry.id} className="py-3">
                <p className="font-medium">
                  {entry.action.replace(/^staff\./, "").replace(/_/g, " ")} ·{" "}
                  {auditSummary(entry)}
                </p>
                <p className="mt-0.5 text-xs text-ink/60">
                  {entry.actorName ?? "System"} (
                  {entry.actorRole ? roleLabel(entry.actorRole) : "—"}) ·{" "}
                  {formatWhen(entry.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
