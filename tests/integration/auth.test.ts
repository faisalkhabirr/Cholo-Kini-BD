import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { generateTotpToken } from "@/modules/auth/crypto";
import {
  acceptInvitation,
  activeOwnerCount,
  createInvitation,
  createOwner,
  getSessionUser,
  login,
  logout,
  resetSessions,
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
});
