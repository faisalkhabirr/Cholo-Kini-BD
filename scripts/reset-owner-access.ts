import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db";
import { sessions, users } from "../src/db/schema/index";
import { recordAudit } from "../src/modules/audit/service";
import {
  generateTemporaryPassword,
  hashPassword,
} from "../src/modules/auth/crypto";
import {
  hasMustChangePasswordColumn,
  setMustChangePassword,
} from "../src/modules/auth/service";

/**
 * Break-glass recovery for an Owner account on the VPS.
 *
 * Usage (inside the worker container, where DATABASE_URL is present):
 *   ./node_modules/.bin/tsx scripts/reset-owner-access.ts \
 *     --email owner@example.com --reset-2fa --reset-password
 *
 * Flags (at least one required):
 *   --reset-2fa       Clear TOTP secret/recovery codes; force re-enrollment on next sign in
 *   --reset-password  Generate a one-time temporary password; force password change on next sign in
 *
 * Every run revokes the Owner's sessions and writes an audit row. The temporary
 * password is printed once to stdout and never stored in plain text or logged.
 */
function readArgs(argv: string[]): {
  email: string | null;
  reset2fa: boolean;
  resetPassword: boolean;
  help: boolean;
} {
  let email: string | null = null;
  let reset2fa = false;
  let resetPassword = false;
  let help = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--email") {
      email = argv[index + 1] ?? null;
      index += 1;
    } else if (arg?.startsWith("--email=")) {
      email = arg.slice("--email=".length);
    } else if (arg === "--reset-2fa") {
      reset2fa = true;
    } else if (arg === "--reset-password") {
      resetPassword = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    }
  }
  return { email, reset2fa, resetPassword, help };
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  if (args.help || !args.email || (!args.reset2fa && !args.resetPassword)) {
    console.error(
      [
        "Usage: tsx scripts/reset-owner-access.ts --email <owner-email> [--reset-2fa] [--reset-password]",
        "At least one of --reset-2fa or --reset-password is required.",
      ].join("\n"),
    );
    process.exitCode = 1;
    return;
  }

  const email = args.email.trim().toLowerCase();
  const [owner] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      status: users.status,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!owner || owner.deletedAt) {
    console.error(`No account found for ${email}.`);
    process.exitCode = 1;
    return;
  }
  if (owner.role !== "OWNER") {
    console.error(`${email} is not an OWNER account; refusing break-glass reset.`);
    process.exitCode = 1;
    return;
  }

  let temporaryPassword: string | null = null;
  if (args.resetPassword) {
    if (!(await hasMustChangePasswordColumn())) {
      console.error(
        "users.must_change_password is missing. Apply the pending migration first.",
      );
      process.exitCode = 1;
      return;
    }
    temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    await db
      .update(users)
      .set({
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
        status: "ACTIVE",
        updatedAt: new Date(),
      })
      .where(eq(users.id, owner.id));
    await setMustChangePassword(owner.id, true);
  }

  if (args.reset2fa) {
    await db
      .update(users)
      .set({
        twoFactorEnabled: false,
        twoFactorSecretEncrypted: null,
        recoveryCodesEncrypted: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, owner.id));
  }

  await db.delete(sessions).where(eq(sessions.userId, owner.id));

  await recordAudit({
    actorId: null,
    actorRole: null,
    action: "owner.break_glass_recovery",
    entityType: "user",
    entityId: owner.id,
    after: {
      email: owner.email,
      resetTwoFactor: args.reset2fa,
      resetPassword: args.resetPassword,
    },
  });

  console.log(`Break-glass recovery completed for ${owner.email}.`);
  console.log(`- Sessions revoked: yes`);
  console.log(`- 2FA reset: ${args.reset2fa ? "yes (must re-enroll at next sign in)" : "no"}`);
  console.log(`- Password reset: ${args.resetPassword ? "yes (must change at next sign in)" : "no"}`);
  if (temporaryPassword) {
    console.log("");
    console.log(`Temporary password (shown once): ${temporaryPassword}`);
  }
  console.log("");
  console.log("Sign in at /admin/login with this password; password change and 2FA setup are enforced.");
}

main()
  .catch((error: unknown) => {
    console.error(
      "Break-glass recovery failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
