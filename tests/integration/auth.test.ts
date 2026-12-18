import { randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { GET as adminMeRoute } from "@/app/api/v1/admin/me/route";
import { POST as staffInviteRoute } from "@/app/api/v1/admin/staff/invite/route";
import { POST as staffResetPasswordRoute } from "@/app/api/v1/admin/staff/[id]/reset-password/route";
import { POST as staffResetTwoFactorRoute } from "@/app/api/v1/admin/staff/[id]/reset-2fa/route";
import { GET as staffListRoute, POST as staffCreateRoute } from "@/app/api/v1/admin/staff/route";
import { POST as enableTwoFactorRoute } from "@/app/api/v1/auth/2fa/enable/route";
import { POST as setupTwoFactorRoute } from "@/app/api/v1/auth/2fa/setup/route";
import { POST as changePasswordRoute } from "@/app/api/v1/auth/change-password/route";
import { POST as logoutRoute } from "@/app/api/v1/auth/logout/route";
import { GET as sessionRoute } from "@/app/api/v1/auth/session/route";
import { SESSION_COOKIE } from "@/modules/auth/constants";
import { generateTotpToken, hashToken } from "@/modules/auth/crypto";
import {
  acceptInvitation,
  activeOwnerCount,
  changePassword,
  createInvitation,
  createOwner,
  createStaffAccount,
  enableTwoFactor,
  getSessionUser,
  login,
  logout,
  resetSessions,
  resetStaffPassword,
  resetStaffTwoFactor,
  setupTwoFactor,
  updateStaff,
  verifyTwoFactor,
} from "@/modules/auth/service";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const cleanupPool = runIntegration
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    })
  : null;

const TEST_DOMAIN = "@auth.test.local";
const password = "correct horse battery staple";
const ownerEmail = `owner-${randomUUID()}${TEST_DOMAIN}`;
const workerEmail = `worker-${randomUUID()}${TEST_DOMAIN}`;
const meta = { ip: "127.0.0.1", userAgent: "vitest" };

const testOrigin = process.env.APP_URL ?? "http://localhost:3000";
const testHost = new URL(testOrigin).host;

function apiRequest(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    token?: string;
    body?: unknown;
  } = {},
): NextRequest {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {};
  if (options.token) headers.cookie = `${SESSION_COOKIE}=${options.token}`;
  if (method !== "GET") {
    headers.origin = testOrigin;
    headers.host = testHost;
    headers["content-type"] = "application/json";
  }
  return new NextRequest(`${testOrigin}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function insertVerifiedSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await cleanupPool!.query(
    `insert into sessions (user_id, token_hash, two_factor_verified, expires_at, last_used_at)
     values ($1, $2, true, now() + interval '1 hour', now())`,
    [userId, hashToken(token)],
  );
  return token;
}

async function signInWithTwoFactor(
  email: string,
  secret: string,
): Promise<string> {
  const started = await login({ email, password, meta });
  if (started.kind !== "two_factor_required") {
    throw new Error("Expected a 2FA challenge");
  }
  const code = await generateTotpToken(secret);
  const verified = await verifyTwoFactor({ token: started.token, code, meta });
  if (!verified) throw new Error("Expected 2FA verification to succeed");
  return started.token;
}

let owner!: Awaited<ReturnType<typeof createOwner>>;
let worker: Awaited<ReturnType<typeof acceptInvitation>> | null = null;

async function cleanupTestRows() {
  await cleanupPool!.query(
    `delete from audit_log
     where actor_id in (select id from users where email like $1)
        or entity_id in (select id::text from users where email like $1)`,
    [`%${TEST_DOMAIN}`],
  );
  await cleanupPool!.query(`delete from staff_invitations where email like $1`, [
    `%${TEST_DOMAIN}`,
  ]);
  await cleanupPool!.query(`delete from users where email like $1`, [
    `%${TEST_DOMAIN}`,
  ]);
}

describe.skipIf(!runIntegration)("staff authentication", () => {
  beforeAll(async () => {
    await cleanupTestRows();
    owner = await createOwner({
      email: ownerEmail,
      password,
      name: "Test Owner",
    });
  });

  afterAll(async () => {
    await cleanupTestRows();
    await cleanupPool?.end();
  });

  it("creates an Owner with 2FA enabled", async () => {
    expect(owner.user.role).toBe("OWNER");
    expect(owner.user.twoFactorEnabled).toBe(true);
    expect(owner.recoveryCodes).toHaveLength(10);
    expect(owner.otpauthUri).toContain("otpauth://totp/");
    expect(await activeOwnerCount()).toBe(1);
  });

  it("locks an account after five failed attempts", async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const result = await login({
        email: ownerEmail,
        password: "wrong-password",
        meta,
      });
      expect(result.kind).toBe("invalid");
    }

    const fifth = await login({
      email: ownerEmail,
      password: "wrong-password",
      meta,
    });
    expect(fifth.kind).toBe("locked");

    const correctButLocked = await login({
      email: ownerEmail,
      password,
      meta,
    });
    expect(correctButLocked.kind).toBe("locked");

    await cleanupPool!.query(
      `update users set failed_login_count = 0, locked_until = null where email = $1`,
      [ownerEmail],
    );
  });

  it("requires 2FA, upgrades the session, and logs out", async () => {
    const started = await login({ email: ownerEmail, password, meta });
    expect(started.kind).toBe("two_factor_required");
    if (started.kind !== "two_factor_required") return;

    expect(await getSessionUser(started.token)).toBeNull();

    const code = await generateTotpToken(owner.secret);
    const verified = await verifyTwoFactor({
      token: started.token,
      code,
      meta,
    });

    expect(verified?.user.email).toBe(ownerEmail);
    expect((await getSessionUser(started.token))?.email).toBe(ownerEmail);

    await logout(started.token, meta);
    expect(await getSessionUser(started.token)).toBeNull();
  });

  it("accepts an invitation and authenticates the new Worker", async () => {
    const invitation = await createInvitation({
      email: workerEmail,
      role: "WORKER",
      actor: owner.user,
    });

    worker = await acceptInvitation({
      token: invitation.token,
      name: "Test Worker",
      password,
    });

    expect(worker.user.role).toBe("WORKER");
    expect(worker.qrDataUrl).toMatch(/^data:image\/png;base64,/);

    const started = await login({ email: workerEmail, password, meta });
    expect(started.kind).toBe("two_factor_required");
    if (started.kind !== "two_factor_required") return;

    const code = await generateTotpToken(worker.secret);
    const verified = await verifyTwoFactor({
      token: started.token,
      code,
      meta,
    });

    expect(verified?.user.role).toBe("WORKER");
    expect((await getSessionUser(started.token))?.email).toBe(workerEmail);
  });

  it("prevents demoting the last active Owner", async () => {
    await expect(
      updateStaff({
        actor: owner.user,
        targetId: owner.user.id,
        role: "MANAGER",
      }),
    ).rejects.toMatchObject({ code: "LAST_OWNER" });
  });

  it("revokes another user's sessions", async () => {
    expect(worker).not.toBeNull();
    if (!worker) return;

    const started = await login({ email: workerEmail, password, meta });
    if (started.kind !== "two_factor_required") {
      throw new Error("Expected a 2FA challenge");
    }

    const code = await generateTotpToken(worker.secret);
    const verified = await verifyTwoFactor({
      token: started.token,
      code,
      meta,
    });
    expect(verified).not.toBeNull();

    await resetSessions({
      actor: owner.user,
      targetId: worker.user.id,
    });

    expect(await getSessionUser(started.token)).toBeNull();
  });
  it("allows only an Owner to create staff directly, including through the API", async () => {
    const ownerToken = await insertVerifiedSession(owner.user.id);

    const anonymousList = await staffListRoute(apiRequest("/api/v1/admin/staff"));
    expect(anonymousList.status).toBe(401);
    expect(((await anonymousList.json()) as { code?: string }).code).toBe("UNAUTHORIZED");

    const anonymousCreate = await staffCreateRoute(
      apiRequest("/api/v1/admin/staff", {
        method: "POST",
        body: { name: "Anon", email: `anon-${randomUUID()}${TEST_DOMAIN}`, role: "WORKER" },
      }),
    );
    expect(anonymousCreate.status).toBe(401);

    for (const role of ["MANAGER", "MODERATOR", "WORKER"] as const) {
      const email = `${role.toLowerCase()}-perm-${randomUUID()}${TEST_DOMAIN}`;
      const invitation = await createInvitation({ email, role, actor: owner.user });
      const accepted = await acceptInvitation({
        token: invitation.token,
        name: `${role} Permission`,
        password,
      });
      const token = await insertVerifiedSession(accepted.user.id);

      await expect(
        createStaffAccount({
          actor: accepted.user,
          name: "Not Allowed",
          email: `nope-${randomUUID()}${TEST_DOMAIN}`,
          role: "WORKER",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      const list = await staffListRoute(
        apiRequest("/api/v1/admin/staff", { token }),
      );
      expect(list.status).toBe(403);
      expect(((await list.json()) as { code?: string }).code).toBe("FORBIDDEN");

      const create = await staffCreateRoute(
        apiRequest("/api/v1/admin/staff", {
          method: "POST",
          token,
          body: {
            name: "Not Allowed",
            email: `nope-api-${randomUUID()}${TEST_DOMAIN}`,
            role: "WORKER",
          },
        }),
      );
      expect(create.status).toBe(403);
      expect(((await create.json()) as { code?: string }).code).toBe("FORBIDDEN");

      const resetPassword = await staffResetPasswordRoute(
        apiRequest(`/api/v1/admin/staff/${owner.user.id}/reset-password`, {
          method: "POST",
          token,
        }),
        { params: Promise.resolve({ id: owner.user.id }) },
      );
      expect(resetPassword.status).toBe(403);

      const resetTwoFactor = await staffResetTwoFactorRoute(
        apiRequest(`/api/v1/admin/staff/${owner.user.id}/reset-2fa`, {
          method: "POST",
          token,
        }),
        { params: Promise.resolve({ id: owner.user.id }) },
      );
      expect(resetTwoFactor.status).toBe(403);

      const invite = await staffInviteRoute(
        apiRequest("/api/v1/admin/staff/invite", {
          method: "POST",
          token,
          body: { email: `invite-nope-${randomUUID()}${TEST_DOMAIN}`, role: "WORKER" },
        }),
      );
      expect(invite.status).toBe(403);
    }

    const ownerList = await staffListRoute(
      apiRequest("/api/v1/admin/staff", { token: ownerToken }),
    );
    expect(ownerList.status).toBe(200);
    const ownerListBody = (await ownerList.json()) as {
      data?: { staff?: Array<{ id: string }>; audit?: unknown[] };
    };
    expect(ownerListBody.data?.staff?.some((row) => row.id === owner.user.id)).toBe(true);
    expect(Array.isArray(ownerListBody.data?.audit)).toBe(true);

    const createdEmail = `api-created-${randomUUID()}${TEST_DOMAIN}`;
    const createResponse = await staffCreateRoute(
      apiRequest("/api/v1/admin/staff", {
        method: "POST",
        token: ownerToken,
        body: { name: "API Created", email: createdEmail, role: "WORKER" },
      }),
    );
    expect(createResponse.status).toBe(201);
    const createdBody = (await createResponse.json()) as {
      data?: {
        user?: { id: string; email: string; mustChangePassword: boolean; twoFactorEnabled: boolean };
        temporaryPassword?: string;
      };
    };
    expect(createdBody.data?.user?.email).toBe(createdEmail);
    expect(createdBody.data?.user?.mustChangePassword).toBe(true);
    expect(createdBody.data?.user?.twoFactorEnabled).toBe(false);
    const temporaryPassword = createdBody.data?.temporaryPassword ?? "";
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);

    const auditRows = await cleanupPool!.query<{ action: string; after_text: string | null }>(
      `select action, after::text as after_text from audit_log where entity_id = $1 order by id`,
      [createdBody.data?.user?.id ?? ""],
    );
    expect(auditRows.rows.some((row) => row.action === "staff.created")).toBe(true);
    expect(
      auditRows.rows.some((row) => (row.after_text ?? "").includes(temporaryPassword)),
    ).toBe(false);

    const inviteEmail = `api-invite-${randomUUID()}${TEST_DOMAIN}`;
    const inviteResponse = await staffInviteRoute(
      apiRequest("/api/v1/admin/staff/invite", {
        method: "POST",
        token: ownerToken,
        body: { email: inviteEmail, role: "WORKER" },
      }),
    );
    expect(inviteResponse.status).toBe(200);
    const inviteBody = (await inviteResponse.json()) as {
      data?: { inviteUrl?: string };
    };
    expect(inviteBody.data?.inviteUrl).toContain("/admin/accept-invite#token=");
    const inviteToken = decodeURIComponent(
      inviteBody.data?.inviteUrl?.split("#token=")[1] ?? "",
    );
    expect(inviteToken.length).toBeGreaterThanOrEqual(16);
    const accepted = await acceptInvitation({
      token: inviteToken,
      name: "API Invited",
      password,
    });
    expect(accepted.user.email).toBe(inviteEmail);
    expect(accepted.user.role).toBe("WORKER");
    expect(accepted.user.twoFactorEnabled).toBe(true);
    expect(accepted.recoveryCodes).toHaveLength(10);
  }, 30_000);

  it("enforces forced password change server-side and then requires 2FA setup", async () => {
    const email = `direct-${randomUUID()}${TEST_DOMAIN}`;
    const created = await createStaffAccount({
      actor: owner.user,
      name: "Direct Moderator",
      email,
      role: "MODERATOR",
    });
    expect(created.user.mustChangePassword).toBe(true);
    expect(created.user.twoFactorEnabled).toBe(false);

    const first = await login({ email, password: created.temporaryPassword, meta });
    expect(first.kind).toBe("authenticated");
    if (first.kind !== "authenticated") return;
    expect(first.user.mustChangePassword).toBe(true);
    const token = first.token;

    const second = await login({ email, password: created.temporaryPassword, meta });
    expect(second.kind).toBe("authenticated");
    if (second.kind !== "authenticated") return;
    const secondToken = second.token;

    const third = await login({ email, password: created.temporaryPassword, meta });
    if (third.kind !== "authenticated") throw new Error("Expected login");
    const logoutResponse = await logoutRoute(
      apiRequest("/api/v1/auth/logout", { method: "POST", token: third.token }),
    );
    expect(logoutResponse.status).toBe(200);
    expect(await getSessionUser(third.token)).toBeNull();

    const meBlocked = await adminMeRoute(
      apiRequest("/api/v1/admin/me", { token }),
    );
    expect(meBlocked.status).toBe(403);
    expect(((await meBlocked.json()) as { code?: string }).code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );

    const staffBlocked = await staffListRoute(
      apiRequest("/api/v1/admin/staff", { token }),
    );
    expect(staffBlocked.status).toBe(403);
    expect(((await staffBlocked.json()) as { code?: string }).code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );

    const createBlocked = await staffCreateRoute(
      apiRequest("/api/v1/admin/staff", {
        method: "POST",
        token,
        body: { name: "Blocked", email: `blocked-${randomUUID()}${TEST_DOMAIN}`, role: "WORKER" },
      }),
    );
    expect(createBlocked.status).toBe(403);
    expect(((await createBlocked.json()) as { code?: string }).code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );

    const sessionBlocked = await sessionRoute(
      apiRequest("/api/v1/auth/session", { token }),
    );
    expect(sessionBlocked.status).toBe(403);
    expect(((await sessionBlocked.json()) as { code?: string }).code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );

    const setupBlocked = await setupTwoFactorRoute(
      apiRequest("/api/v1/auth/2fa/setup", { method: "POST", token }),
    );
    expect(setupBlocked.status).toBe(403);
    expect(((await setupBlocked.json()) as { code?: string }).code).toBe(
      "PASSWORD_CHANGE_REQUIRED",
    );

    const weakService = await changePassword({
      userId: created.user.id,
      currentToken: token,
      currentPassword: created.temporaryPassword,
      newPassword: "too short",
      meta,
    }).catch((error: unknown) => error);
    expect(weakService).toMatchObject({ code: "WEAK_PASSWORD" });

    const wrongCurrent = await changePasswordRoute(
      apiRequest("/api/v1/auth/change-password", {
        method: "POST",
        token,
        body: { currentPassword: "wrong current password", newPassword: "a new long password 123" },
      }),
    );
    expect(wrongCurrent.status).toBe(400);
    expect(((await wrongCurrent.json()) as { code?: string }).code).toBe("INVALID_PASSWORD");

    const shortNew = await changePasswordRoute(
      apiRequest("/api/v1/auth/change-password", {
        method: "POST",
        token,
        body: { currentPassword: created.temporaryPassword, newPassword: "short" },
      }),
    );
    expect(shortNew.status).toBe(400);
    expect(((await shortNew.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");

    const newPassword = "a brand new passphrase 2026";
    const changed = await changePasswordRoute(
      apiRequest("/api/v1/auth/change-password", {
        method: "POST",
        token,
        body: { currentPassword: created.temporaryPassword, newPassword },
      }),
    );
    expect(changed.status).toBe(200);

    const currentUser = await getSessionUser(token);
    expect(currentUser?.mustChangePassword).toBe(false);
    expect(await getSessionUser(secondToken)).toBeNull();
    expect((await login({ email, password: created.temporaryPassword, meta })).kind).toBe(
      "invalid",
    );

    const freshLogin = await login({ email, password: newPassword, meta });
    expect(freshLogin.kind).toBe("authenticated");
    if (freshLogin.kind !== "authenticated") return;
    expect(freshLogin.user.mustChangePassword).toBe(false);
    expect(freshLogin.user.twoFactorEnabled).toBe(false);

    const meNeeds2fa = await adminMeRoute(apiRequest("/api/v1/admin/me", { token }));
    expect(meNeeds2fa.status).toBe(403);
    expect(((await meNeeds2fa.json()) as { code?: string }).code).toBe(
      "TWO_FACTOR_SETUP_REQUIRED",
    );

    const setupResponse = await setupTwoFactorRoute(
      apiRequest("/api/v1/auth/2fa/setup", { method: "POST", token }),
    );
    expect(setupResponse.status).toBe(200);
    const setupBody = (await setupResponse.json()) as {
      data?: { secret?: string; qrDataUrl?: string };
    };
    expect(setupBody.data?.secret).toBeTruthy();
    const code = await generateTotpToken(setupBody.data?.secret ?? "");
    const enableResponse = await enableTwoFactorRoute(
      apiRequest("/api/v1/auth/2fa/enable", {
        method: "POST",
        token,
        body: { code },
      }),
    );
    expect(enableResponse.status).toBe(200);
    const enableBody = (await enableResponse.json()) as {
      data?: { recoveryCodes?: string[] };
    };
    expect(enableBody.data?.recoveryCodes).toHaveLength(10);

    const meAfter = await adminMeRoute(apiRequest("/api/v1/admin/me", { token }));
    expect(meAfter.status).toBe(200);
    expect(
      ((await meAfter.json()) as { data?: { user?: { email?: string } } }).data?.user?.email,
    ).toBe(email);

    const forbiddenStaff = await staffListRoute(
      apiRequest("/api/v1/admin/staff", { token }),
    );
    expect(forbiddenStaff.status).toBe(403);
    expect(((await forbiddenStaff.json()) as { code?: string }).code).toBe("FORBIDDEN");
  }, 30_000);

  it("protects the last active Owner and blocks self-deactivation and self-demotion", async () => {
    await expect(
      updateStaff({
        actor: owner.user,
        targetId: owner.user.id,
        status: "SUSPENDED",
      }),
    ).rejects.toMatchObject({ code: "LAST_OWNER" });

    const secondOwnerEmail = `owner2-${randomUUID()}${TEST_DOMAIN}`;
    const secondOwner = await createStaffAccount({
      actor: owner.user,
      name: "Second Owner",
      email: secondOwnerEmail,
      role: "OWNER",
    });
    expect(await activeOwnerCount()).toBe(2);

    await expect(
      updateStaff({
        actor: owner.user,
        targetId: owner.user.id,
        role: "MANAGER",
      }),
    ).rejects.toMatchObject({ code: "SELF_CHANGE_NOT_ALLOWED" });

    await expect(
      updateStaff({
        actor: owner.user,
        targetId: owner.user.id,
        status: "SUSPENDED",
      }),
    ).rejects.toMatchObject({ code: "SELF_CHANGE_NOT_ALLOWED" });

    const demoted = await updateStaff({
      actor: owner.user,
      targetId: secondOwner.user.id,
      role: "MANAGER",
    });
    expect(demoted.role).toBe("MANAGER");
    expect(await activeOwnerCount()).toBe(1);

    await expect(
      updateStaff({
        actor: owner.user,
        targetId: owner.user.id,
        role: "MANAGER",
      }),
    ).rejects.toMatchObject({ code: "LAST_OWNER" });

    const auditRows = await cleanupPool!.query<{ action: string; after_text: string | null }>(
      `select action, after::text as after_text from audit_log where entity_id = $1 order by id`,
      [secondOwner.user.id],
    );
    expect(auditRows.rows.some((row) => row.action === "staff.created")).toBe(true);
    expect(auditRows.rows.some((row) => row.action === "staff.updated")).toBe(true);
    expect(
      auditRows.rows.some((row) => (row.after_text ?? "").includes(secondOwner.temporaryPassword)),
    ).toBe(false);
  }, 30_000);

  it("rejects login and revokes sessions for a deactivated staff account", async () => {
    expect(worker).not.toBeNull();
    if (!worker) return;

    const started = await login({ email: workerEmail, password, meta });
    if (started.kind !== "two_factor_required") {
      throw new Error("Expected a 2FA challenge");
    }
    const code = await generateTotpToken(worker.secret);
    const verified = await verifyTwoFactor({ token: started.token, code, meta });
    expect(verified).not.toBeNull();
    expect(await getSessionUser(started.token)).not.toBeNull();

    const deactivated = await updateStaff({
      actor: owner.user,
      targetId: worker.user.id,
      status: "SUSPENDED",
    });
    expect(deactivated.status).toBe("SUSPENDED");
    expect(await getSessionUser(started.token)).toBeNull();
    expect((await login({ email: workerEmail, password, meta })).kind).toBe("invalid");

    const apiDenied = await adminMeRoute(
      apiRequest("/api/v1/admin/me", { token: started.token }),
    );
    expect(apiDenied.status).toBe(401);
  }, 30_000);

  it("resets another staff member's password and 2FA, and blocks self-reset", async () => {
    await expect(
      resetStaffPassword({ actor: owner.user, targetId: owner.user.id }),
    ).rejects.toMatchObject({ code: "SELF_RESET_NOT_ALLOWED" });
    await expect(
      resetStaffTwoFactor({ actor: owner.user, targetId: owner.user.id }),
    ).rejects.toMatchObject({ code: "SELF_RESET_NOT_ALLOWED" });

    const targetEmail = `reset-target-${randomUUID()}${TEST_DOMAIN}`;
    const targetInvite = await createInvitation({
      email: targetEmail,
      role: "MANAGER",
      actor: owner.user,
    });
    const target = await acceptInvitation({
      token: targetInvite.token,
      name: "Reset Target",
      password,
    });
    const targetToken = await signInWithTwoFactor(targetEmail, target.secret);
    expect(await getSessionUser(targetToken)).not.toBeNull();

    const reset = await resetStaffPassword({
      actor: owner.user,
      targetId: target.user.id,
    });
    expect(reset.user.mustChangePassword).toBe(true);
    expect(reset.temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(await getSessionUser(targetToken)).toBeNull();
    expect((await login({ email: targetEmail, password, meta })).kind).toBe("invalid");

    const tempLogin = await login({
      email: targetEmail,
      password: reset.temporaryPassword,
      meta,
    });
    expect(tempLogin.kind).toBe("two_factor_required");
    if (tempLogin.kind !== "two_factor_required") return;
    const tempVerified = await verifyTwoFactor({
      token: tempLogin.token,
      code: await generateTotpToken(target.secret),
      meta,
    });
    expect(tempVerified?.user.mustChangePassword).toBe(true);

    const twoFactorEmail = `reset-2fa-${randomUUID()}${TEST_DOMAIN}`;
    const twoFactorInvite = await createInvitation({
      email: twoFactorEmail,
      role: "WORKER",
      actor: owner.user,
    });
    const twoFactorUser = await acceptInvitation({
      token: twoFactorInvite.token,
      name: "Reset 2FA",
      password,
    });
    const twoFactorToken = await signInWithTwoFactor(twoFactorEmail, twoFactorUser.secret);

    const resetTwoFactor = await resetStaffTwoFactor({
      actor: owner.user,
      targetId: twoFactorUser.user.id,
    });
    expect(resetTwoFactor.twoFactorEnabled).toBe(false);
    expect(await getSessionUser(twoFactorToken)).toBeNull();

    const passwordOnlyLogin = await login({
      email: twoFactorEmail,
      password,
      meta,
    });
    expect(passwordOnlyLogin.kind).toBe("authenticated");
    if (passwordOnlyLogin.kind !== "authenticated") return;
    expect(passwordOnlyLogin.user.twoFactorEnabled).toBe(false);
    expect(passwordOnlyLogin.user.mustChangePassword).toBe(false);

    const blockedUntil2fa = await adminMeRoute(
      apiRequest("/api/v1/admin/me", { token: passwordOnlyLogin.token }),
    );
    expect(blockedUntil2fa.status).toBe(403);
    expect(((await blockedUntil2fa.json()) as { code?: string }).code).toBe(
      "TWO_FACTOR_SETUP_REQUIRED",
    );

    const setup = await setupTwoFactor(twoFactorUser.user.id);
    await enableTwoFactor({
      userId: twoFactorUser.user.id,
      code: await generateTotpToken(setup.secret),
    });
    const allowedAgain = await adminMeRoute(
      apiRequest("/api/v1/admin/me", { token: passwordOnlyLogin.token }),
    );
    expect(allowedAgain.status).toBe(200);

    const auditRows = await cleanupPool!.query<{ action: string; after_text: string | null }>(
      `select action, after::text as after_text from audit_log where entity_id = $1 order by id`,
      [target.user.id],
    );
    expect(auditRows.rows.some((row) => row.action === "staff.password_reset")).toBe(true);
    expect(
      auditRows.rows.some((row) => (row.after_text ?? "").includes(reset.temporaryPassword)),
    ).toBe(false);

    const twoFactorAudit = await cleanupPool!.query<{ action: string }>(
      `select action from audit_log where entity_id = $1 order by id`,
      [twoFactorUser.user.id],
    );
    expect(twoFactorAudit.rows.some((row) => row.action === "staff.two_factor_reset")).toBe(
      true,
    );
  }, 30_000);

});
