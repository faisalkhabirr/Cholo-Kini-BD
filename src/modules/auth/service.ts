import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import { auditLog, sessions, staffInvitations, users } from "@/db/schema/index";
import { recordAudit } from "@/modules/audit/service";
import {
  PENDING_2FA_TTL_SECONDS,
  SESSION_IDLE_TIMEOUT_SECONDS,
  SESSION_TTL_SECONDS,
} from "./constants";
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateSessionToken,
  generateTemporaryPassword,
  generateTotpSecret,
  hashPassword,
  hashRecoveryCode,
  hashToken,
  totpUri,
  verifyPassword,
  verifyRecoveryCode,
  verifyTotp,
} from "./crypto";
import { AuthError } from "./errors";
import { hasPermission, type StaffRole } from "./permissions";

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  status: "INVITED" | "ACTIVE" | "SUSPENDED";
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
};

export type RequestMeta = {
  ip: string | null;
  userAgent: string | null;
};

/** Legacy user columns only — keeps auth working even before the must_change_password column exists. */
const legacyUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  emailVerified: users.emailVerified,
  passwordHash: users.passwordHash,
  role: users.role,
  status: users.status,
  twoFactorSecretEncrypted: users.twoFactorSecretEncrypted,
  twoFactorEnabled: users.twoFactorEnabled,
  recoveryCodesEncrypted: users.recoveryCodesEncrypted,
  lastLoginAt: users.lastLoginAt,
  failedLoginCount: users.failedLoginCount,
  lockedUntil: users.lockedUntil,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
  deletedAt: users.deletedAt,
};

const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  status: users.status,
  twoFactorEnabled: users.twoFactorEnabled,
  lastLoginAt: users.lastLoginAt,
};

type LegacyUser = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  passwordHash: string;
  role: StaffRole;
  status: "INVITED" | "ACTIVE" | "SUSPENDED";
  twoFactorSecretEncrypted: string | null;
  twoFactorEnabled: boolean;
  recoveryCodesEncrypted: string | null;
  lastLoginAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
};

type PublicUserSource = Pick<
  LegacyUser,
  "id" | "name" | "email" | "role" | "status" | "twoFactorEnabled" | "lastLoginAt"
>;

function toPublicUser(user: PublicUserSource, mustChangePassword = false): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    twoFactorEnabled: user.twoFactorEnabled,
    mustChangePassword,
    lastLoginAt: user.lastLoginAt,
  };
}

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Insert a user using only the pre-0007 columns. Drizzle's typed insert()
 * includes every schema column (even omitted/default ones) in the column list,
 * which would fail if the new must_change_password column is not applied yet.
 */
async function insertLegacyUser(
  tx: DbTransaction,
  input: {
    name: string;
    email: string;
    passwordHash: string;
    role: StaffRole;
    status: "INVITED" | "ACTIVE" | "SUSPENDED";
    twoFactorSecretEncrypted: string | null;
    twoFactorEnabled: boolean;
    recoveryCodesEncrypted: string | null;
  },
): Promise<PublicUserSource> {
  const result = await tx.execute(sql`
    insert into "users" (
      "name",
      "email",
      "email_verified",
      "password_hash",
      "role",
      "status",
      "two_factor_secret_encrypted",
      "two_factor_enabled",
      "recovery_codes_encrypted"
    ) values (
      ${input.name},
      ${input.email},
      true,
      ${input.passwordHash},
      ${input.role},
      ${input.status},
      ${input.twoFactorSecretEncrypted},
      ${input.twoFactorEnabled},
      ${input.recoveryCodesEncrypted}
    )
    returning
      "id",
      "name",
      "email",
      "role",
      "status",
      "two_factor_enabled" as "twoFactorEnabled",
      "last_login_at" as "lastLoginAt"
  `);
  const rows = (result as unknown as { rows?: PublicUserSource[] }).rows ?? [];
  const row = rows[0];
  if (!row) {
    throw new AuthError("CREATE_FAILED", 500, "Could not create the user.");
  }
  return row;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

let mustChangeColumnCache: boolean | null = null;
let dummyPasswordHash: Promise<string> | null = null;

/** Burn comparable Argon2 work when the account does not exist/is inactive. */
async function verifyDummyPassword(password: string): Promise<void> {
  dummyPasswordHash ??= hashPassword("threecart-dummy-password-never-used");
  try {
    await verifyPassword(password, await dummyPasswordHash);
  } catch {
    // Timing equalisation only.
  }
}

export async function hasMustChangePasswordColumn(): Promise<boolean> {
  if (mustChangeColumnCache === true) return true;
  const result = await db.execute(sql`
    select exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'users'
        and column_name = 'must_change_password'
    ) as present`);
  const row = (result.rows?.[0] ?? {}) as { present?: boolean };
  const present = Boolean(row.present);
  // Cache only the positive result: migrations are expand-only, and if code
  // starts before the migration runs, the next request should pick it up.
  if (present) mustChangeColumnCache = true;
  return present;
}

async function getMustChangePassword(userId: string): Promise<boolean> {
  if (!(await hasMustChangePasswordColumn())) return false;
  const result = await db.execute(
    sql`select must_change_password as flag from users where id = ${userId} limit 1`,
  );
  const row = (result.rows?.[0] ?? {}) as { flag?: boolean };
  return Boolean(row.flag);
}

export async function setMustChangePassword(
  userId: string,
  value: boolean,
): Promise<void> {
  if (!(await hasMustChangePasswordColumn())) {
    if (value) {
      throw new AuthError(
        "SCHEMA_UPDATE_PENDING",
        503,
        "Password-change flags are unavailable until the pending database migration is applied.",
      );
    }
    return;
  }
  await db.execute(
    sql`update users set must_change_password = ${value}, updated_at = now() where id = ${userId}`,
  );
}

async function findUserByEmail(
  email: string,
): Promise<(LegacyUser & { mustChangePassword: boolean }) | null> {
  const [user] = await db
    .select(legacyUserColumns)
    .from(users)
    .where(and(eq(users.email, normalizeEmail(email)), isNull(users.deletedAt)))
    .limit(1);
  if (!user) return null;
  return { ...user, mustChangePassword: await getMustChangePassword(user.id) };
}

async function createSession(
  userId: string,
  options: {
    twoFactorVerified: boolean;
    ttlSeconds: number;
    meta: RequestMeta;
  },
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + options.ttlSeconds * 1000);

  await db.insert(sessions).values({
    userId,
    tokenHash: hashToken(token),
    twoFactorVerified: options.twoFactorVerified,
    expiresAt,
    ip: options.meta.ip,
    userAgent: options.meta.userAgent,
    lastUsedAt: new Date(),
  });

  return { token, expiresAt };
}

export type LoginResult =
  | { kind: "invalid" }
  | { kind: "locked" }
  | {
      kind: "two_factor_required" | "authenticated";
      token: string;
      expiresAt: Date;
      user: PublicUser;
    };

export async function login(input: {
  email: string;
  password: string;
  meta: RequestMeta;
}): Promise<LoginResult> {
  const user = await findUserByEmail(input.email);

  if (!user || user.status !== "ACTIVE") {
    await verifyDummyPassword(input.password);
    return { kind: "invalid" };
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    return { kind: "locked" };
  }

  const passwordValid = await verifyPassword(input.password, user.passwordHash);

  if (!passwordValid) {
    const failedLoginCount = user.failedLoginCount + 1;
    const lockedUntil =
      failedLoginCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;

    await db
      .update(users)
      .set({
        failedLoginCount,
        lockedUntil,
        updatedAt: now,
      })
      .where(eq(users.id, user.id));

    await recordAudit({
      actorId: user.id,
      actorRole: user.role,
      action: "auth.login_failed",
      entityType: "user",
      entityId: user.id,
      ip: input.meta.ip,
      userAgent: input.meta.userAgent,
    });

    return failedLoginCount >= 5 ? { kind: "locked" } : { kind: "invalid" };
  }

  await db
    .update(users)
    .set({
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: now,
      updatedAt: now,
    })
    .where(eq(users.id, user.id));

  const twoFactorRequired = user.twoFactorEnabled;
  const session = await createSession(user.id, {
    twoFactorVerified: !twoFactorRequired,
    ttlSeconds: twoFactorRequired ? PENDING_2FA_TTL_SECONDS : SESSION_TTL_SECONDS,
    meta: input.meta,
  });

  await recordAudit({
    actorId: user.id,
    actorRole: user.role,
    action: twoFactorRequired ? "auth.login_2fa_pending" : "auth.login",
    entityType: "user",
    entityId: user.id,
    ip: input.meta.ip,
    userAgent: input.meta.userAgent,
  });

  return {
    kind: twoFactorRequired ? "two_factor_required" : "authenticated",
    token: session.token,
    expiresAt: session.expiresAt,
    user: toPublicUser(user, user.mustChangePassword),
  };
}

export async function verifyTwoFactor(input: {
  token: string;
  code: string;
  meta: RequestMeta;
}): Promise<{ token: string; user: PublicUser; expiresAt: Date } | null> {
  const tokenHash = hashToken(input.token);
  const [row] = await db
    .select({
      sessionId: sessions.id,
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      status: users.status,
      twoFactorEnabled: users.twoFactorEnabled,
      twoFactorSecretEncrypted: users.twoFactorSecretEncrypted,
      recoveryCodesEncrypted: users.recoveryCodesEncrypted,
      lastLoginAt: users.lastLoginAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, new Date()),
        eq(users.status, "ACTIVE"),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);

  if (!row || !row.twoFactorEnabled || !row.twoFactorSecretEncrypted) {
    return null;
  }

  let valid = false;
  try {
    valid = await verifyTotp(
      decryptSecret(row.twoFactorSecretEncrypted),
      input.code,
    );
  } catch {
    valid = false;
  }

  let usedRecoveryCode = false;
  if (!valid && row.recoveryCodesEncrypted) {
    try {
      const hashes = JSON.parse(decryptSecret(row.recoveryCodesEncrypted)) as string[];
      if (verifyRecoveryCode(input.code, hashes)) {
        valid = true;
        usedRecoveryCode = true;
        const remaining = hashes.filter(
          (hash) => hash !== hashRecoveryCode(input.code),
        );
        await db
          .update(users)
          .set({
            recoveryCodesEncrypted: encryptSecret(JSON.stringify(remaining)),
            updatedAt: new Date(),
          })
          .where(eq(users.id, row.id));
      }
    } catch {
      valid = false;
    }
  }

  if (!valid) {
    return null;
  }

  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await db
    .update(sessions)
    .set({
      twoFactorVerified: true,
      expiresAt,
      lastUsedAt: new Date(),
    })
    .where(eq(sessions.id, row.sessionId));

  await db
    .update(users)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, row.id));

  await recordAudit({
    actorId: row.id,
    actorRole: row.role,
    action: usedRecoveryCode ? "auth.2fa_recovery_used" : "auth.2fa_verified",
    entityType: "user",
    entityId: row.id,
    ip: input.meta.ip,
    userAgent: input.meta.userAgent,
  });

  return {
    token: input.token,
    user: toPublicUser(row, await getMustChangePassword(row.id)),
    expiresAt,
  };
}

export async function getSessionUser(token: string): Promise<PublicUser | null> {
  const tokenHash = hashToken(token);
  const now = new Date();
  const idleCutoff = new Date(now.getTime() - SESSION_IDLE_TIMEOUT_SECONDS * 1000);
  const [row] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      status: users.status,
      twoFactorEnabled: users.twoFactorEnabled,
      lastLoginAt: users.lastLoginAt,
      sessionId: sessions.id,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        eq(sessions.twoFactorVerified, true),
        gt(sessions.expiresAt, now),
        gt(sessions.lastUsedAt, idleCutoff),
        eq(users.status, "ACTIVE"),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  await db
    .update(sessions)
    .set({ lastUsedAt: new Date() })
    .where(eq(sessions.id, row.sessionId));

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    twoFactorEnabled: row.twoFactorEnabled,
    mustChangePassword: await getMustChangePassword(row.id),
    lastLoginAt: row.lastLoginAt,
  };
}

export async function logout(token: string, meta: RequestMeta): Promise<void> {
  const user = await getSessionUser(token);
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));

  if (user) {
    await recordAudit({
      actorId: user.id,
      actorRole: user.role,
      action: "auth.logout",
      entityType: "user",
      entityId: user.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }
}

export async function revokeUserSessions(userId: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

async function countActiveOwners(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(
      and(
        eq(users.role, "OWNER"),
        eq(users.status, "ACTIVE"),
        isNull(users.deletedAt),
      ),
    );

  return Number(row?.count ?? 0);
}

export async function createOwner(input: {
  email: string;
  password: string;
  name: string;
}): Promise<{
  user: PublicUser;
  secret: string;
  otpauthUri: string;
  recoveryCodes: string[];
}> {
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(728341)`);

    const [ownerCount] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(
        and(
          eq(users.role, "OWNER"),
          eq(users.status, "ACTIVE"),
          isNull(users.deletedAt),
        ),
      );

    if (Number(ownerCount?.count ?? 0) > 0) {
      throw new AuthError(
        "OWNER_EXISTS",
        409,
        "An active Owner already exists. Use the staff invitation flow.",
      );
    }

    const email = normalizeEmail(input.email);
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      throw new AuthError("EMAIL_EXISTS", 409, "A user with this email already exists.");
    }

    const secret = generateTotpSecret();
    const recoveryCodes = generateRecoveryCodes();
    const passwordHash = await hashPassword(input.password);

    const created = await insertLegacyUser(tx, {
      name: input.name,
      email,
      passwordHash,
      role: "OWNER",
      status: "ACTIVE",
      twoFactorSecretEncrypted: encryptSecret(secret),
      twoFactorEnabled: true,
      recoveryCodesEncrypted: encryptSecret(
        JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
      ),
    });

    return { created, secret, recoveryCodes };
  });

  await recordAudit({
    actorId: null,
    actorRole: null,
    action: "auth.owner_created",
    entityType: "user",
    entityId: result.created.id,
    after: { email: result.created.email, role: result.created.role },
  });

  return {
    user: toPublicUser(result.created),
    secret: result.secret,
    otpauthUri: totpUri(result.created.email, result.secret),
    recoveryCodes: result.recoveryCodes,
  };
}

export async function createInvitation(input: {
  email: string;
  role: StaffRole;
  actor: PublicUser;
}): Promise<{ token: string; expiresAt: Date }> {
  requireStaffManager(input.actor);
  const email = normalizeEmail(input.email);
  const existing = await findUserByEmail(email);

  if (existing) {
    throw new AuthError("EMAIL_EXISTS", 409, "A user with this email already exists.");
  }

  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

  await db.insert(staffInvitations).values({
    email,
    role: input.role,
    tokenHash: hashToken(token),
    invitedBy: input.actor.id,
    expiresAt,
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.invited",
    entityType: "staff_invitation",
    entityId: email,
    after: { email, role: input.role, expiresAt: expiresAt.toISOString() },
  });

  return { token, expiresAt };
}

export async function acceptInvitation(input: {
  token: string;
  name: string;
  password: string;
}): Promise<{
  user: PublicUser;
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
  recoveryCodes: string[];
}> {
  const tokenHash = hashToken(input.token);
  const [invitation] = await db
    .select()
    .from(staffInvitations)
    .where(eq(staffInvitations.tokenHash, tokenHash))
    .limit(1);

  if (
    !invitation ||
    invitation.acceptedAt ||
    invitation.expiresAt <= new Date()
  ) {
    throw new AuthError(
      "INVITE_INVALID",
      410,
      "This invitation is invalid or has expired.",
    );
  }

  const existing = await findUserByEmail(invitation.email);
  if (existing) {
    throw new AuthError("EMAIL_EXISTS", 409, "A user with this email already exists.");
  }

  const secret = generateTotpSecret();
  const recoveryCodes = generateRecoveryCodes();
  const passwordHash = await hashPassword(input.password);
  const email = normalizeEmail(invitation.email);

  const created = await db.transaction(async (tx) => {
    const user = await insertLegacyUser(tx, {
      name: input.name.trim(),
      email,
      passwordHash,
      role: invitation.role,
      status: "ACTIVE",
      twoFactorSecretEncrypted: encryptSecret(secret),
      twoFactorEnabled: true,
      recoveryCodesEncrypted: encryptSecret(
        JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
      ),
    });

    await tx
      .update(staffInvitations)
      .set({ acceptedAt: new Date() })
      .where(eq(staffInvitations.id, invitation.id));

    return user;
  });

  await recordAudit({
    actorId: null,
    actorRole: null,
    action: "staff.invitation_accepted",
    entityType: "user",
    entityId: created.id,
    after: { email: created.email, role: created.role },
  });

  const uri = totpUri(created.email, secret);
  const qrDataUrl = await QRCode.toDataURL(uri);

  return {
    user: toPublicUser(created),
    secret,
    otpauthUri: uri,
    qrDataUrl,
    recoveryCodes,
  };
}

export async function updateStaff(input: {
  actor: PublicUser;
  targetId: string;
  role?: StaffRole;
  status?: "ACTIVE" | "SUSPENDED";
}): Promise<PublicUser> {
  if (!hasPermission(input.actor.role, "staff.manage")) {
    throw new AuthError("FORBIDDEN", 403, "You do not have permission to manage staff.");
  }

  const updated = await db.transaction(async (tx) => {
    // Serialize role/status changes with Owner creation so two concurrent
    // demotions can never remove the last active Owner.
    await tx.execute(sql`select pg_advisory_xact_lock(728341)`);

    const [target] = await tx
      .select(legacyUserColumns)
      .from(users)
      .where(and(eq(users.id, input.targetId), isNull(users.deletedAt)))
      .for("update");

    if (!target) {
      throw new AuthError("NOT_FOUND", 404, "Staff user not found.");
    }

    const roleChanges = input.role !== undefined && input.role !== target.role;
    const statusChanges = input.status !== undefined && input.status !== target.status;

    const removesActiveOwner =
      target.role === "OWNER" &&
      target.status === "ACTIVE" &&
      ((input.role !== undefined && input.role !== "OWNER") ||
        (input.status !== undefined && input.status !== "ACTIVE"));

    if (removesActiveOwner) {
      const [ownerCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(
          and(
            eq(users.role, "OWNER"),
            eq(users.status, "ACTIVE"),
            isNull(users.deletedAt),
          ),
        );

      if (Number(ownerCount?.count ?? 0) <= 1) {
        throw new AuthError(
          "LAST_OWNER",
          409,
          "The last active Owner cannot be demoted or suspended.",
        );
      }
    }

    if (input.targetId === input.actor.id && (roleChanges || statusChanges)) {
      throw new AuthError(
        "SELF_CHANGE_NOT_ALLOWED",
        400,
        "You cannot change your own role or deactivate your own account.",
      );
    }

    const [row] = await tx
      .update(users)
      .set({
        role: input.role ?? target.role,
        status: input.status ?? target.status,
        updatedAt: new Date(),
      })
      .where(eq(users.id, input.targetId))
      .returning(publicUserColumns);

    if (statusChanges || roleChanges) {
      await tx.delete(sessions).where(eq(sessions.userId, input.targetId));
    }

    return { row, before: { role: target.role, status: target.status } };
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.updated",
    entityType: "user",
    entityId: updated.row.id,
    before: updated.before,
    after: {
      email: updated.row.email,
      role: updated.row.role,
      status: updated.row.status,
    },
  });

  return toPublicUser(updated.row, await getMustChangePassword(updated.row.id));
}

export async function resetSessions(input: {
  actor: PublicUser;
  targetId: string;
}): Promise<void> {
  if (!hasPermission(input.actor.role, "staff.manage")) {
    throw new AuthError("FORBIDDEN", 403, "You do not have permission to manage staff.");
  }
  await revokeUserSessions(input.targetId);
  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.sessions_revoked",
    entityType: "user",
    entityId: input.targetId,
  });
}

export async function setupTwoFactor(userId: string): Promise<{
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
}> {
  const [user] = await db
    .select(legacyUserColumns)
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);

  if (!user) {
    throw new AuthError("NOT_FOUND", 404, "User not found.");
  }
  if (user.twoFactorEnabled) {
    throw new AuthError("ALREADY_ENABLED", 409, "Two-factor authentication is already enabled.");
  }

  const secret = generateTotpSecret();
  await db
    .update(users)
    .set({
      twoFactorSecretEncrypted: encryptSecret(secret),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));

  const uri = totpUri(user.email, secret);
  return {
    secret,
    otpauthUri: uri,
    qrDataUrl: await QRCode.toDataURL(uri),
  };
}

export async function enableTwoFactor(input: {
  userId: string;
  code: string;
}): Promise<string[]> {
  const [user] = await db
    .select(legacyUserColumns)
    .from(users)
    .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
    .limit(1);

  if (!user || !user.twoFactorSecretEncrypted) {
    throw new AuthError("2FA_NOT_SET_UP", 400, "Start two-factor setup first.");
  }

  const valid = await verifyTotp(
    decryptSecret(user.twoFactorSecretEncrypted),
    input.code,
  );

  if (!valid) {
    throw new AuthError("INVALID_2FA", 401, "Invalid two-factor code.");
  }

  const recoveryCodes = generateRecoveryCodes();
  await db
    .update(users)
    .set({
      twoFactorEnabled: true,
      recoveryCodesEncrypted: encryptSecret(
        JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
      ),
      updatedAt: new Date(),
    })
    .where(eq(users.id, input.userId));

  await recordAudit({
    actorId: user.id,
    actorRole: user.role,
    action: "auth.2fa_enabled",
    entityType: "user",
    entityId: user.id,
  });

  return recoveryCodes;
}

function requireStaffManager(actor: PublicUser): void {
  if (!hasPermission(actor.role, "staff.manage")) {
    throw new AuthError("FORBIDDEN", 403, "You do not have permission to manage staff.");
  }
}

export async function changePassword(input: {
  userId: string;
  currentToken: string;
  currentPassword: string;
  newPassword: string;
  meta: RequestMeta;
}): Promise<void> {
  if (input.newPassword.length < 12) {
    throw new AuthError("WEAK_PASSWORD", 400, "Password must be at least 12 characters.");
  }

  const [user] = await db
    .select(legacyUserColumns)
    .from(users)
    .where(
      and(
        eq(users.id, input.userId),
        eq(users.status, "ACTIVE"),
        isNull(users.deletedAt),
      ),
    )
    .limit(1);

  if (!user) {
    throw new AuthError("UNAUTHORIZED", 401, "Authentication required.");
  }

  const currentValid = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!currentValid) {
    throw new AuthError("INVALID_PASSWORD", 400, "Current password is incorrect.");
  }

  if (await verifyPassword(input.newPassword, user.passwordHash)) {
    throw new AuthError(
      "PASSWORD_REUSE",
      400,
      "Choose a password different from your current password.",
    );
  }

  const passwordHash = await hashPassword(input.newPassword);
  const hasMustChangeColumn = await hasMustChangePasswordColumn();
  const currentHash = hashToken(input.currentToken);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));

    if (hasMustChangeColumn) {
      await tx.execute(
        sql`update users set must_change_password = false where id = ${user.id}`,
      );
    }

    await tx
      .delete(sessions)
      .where(and(eq(sessions.userId, user.id), ne(sessions.tokenHash, currentHash)));
  });

  await recordAudit({
    actorId: user.id,
    actorRole: user.role,
    action: "auth.password_changed",
    entityType: "user",
    entityId: user.id,
    ip: input.meta.ip,
    userAgent: input.meta.userAgent,
  });
}

export async function createStaffAccount(input: {
  actor: PublicUser;
  name: string;
  email: string;
  role: StaffRole;
}): Promise<{ user: PublicUser; temporaryPassword: string }> {
  requireStaffManager(input.actor);

  if (!(await hasMustChangePasswordColumn())) {
    throw new AuthError(
      "SCHEMA_UPDATE_PENDING",
      503,
      "Staff creation is unavailable until the pending database migration is applied.",
    );
  }

  const email = normalizeEmail(input.email);
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    throw new AuthError("EMAIL_EXISTS", 409, "A user with this email already exists.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(users)
      .values({
        name: input.name.trim(),
        email,
        emailVerified: true,
        passwordHash,
        role: input.role,
        status: "ACTIVE",
        twoFactorEnabled: false,
      })
      .returning(publicUserColumns);
    if (!row) {
      throw new AuthError("CREATE_FAILED", 500, "Could not create the staff account.");
    }
    await tx.execute(
      sql`update users set must_change_password = true, updated_at = now() where id = ${row.id}`,
    );
    return row;
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.created",
    entityType: "user",
    entityId: created.id,
    after: { name: created.name, email: created.email, role: created.role, status: created.status },
  });

  return { user: toPublicUser(created, true), temporaryPassword };
}

export async function resetStaffPassword(input: {
  actor: PublicUser;
  targetId: string;
}): Promise<{ user: PublicUser; temporaryPassword: string }> {
  requireStaffManager(input.actor);
  if (input.targetId === input.actor.id) {
    throw new AuthError(
      "SELF_RESET_NOT_ALLOWED",
      400,
      "Use the change-password page for your own account.",
    );
  }
  if (!(await hasMustChangePasswordColumn())) {
    throw new AuthError(
      "SCHEMA_UPDATE_PENDING",
      503,
      "Password resets are unavailable until the pending database migration is applied.",
    );
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const updated = await db.transaction(async (tx) => {
    const [target] = await tx
      .select(publicUserColumns)
      .from(users)
      .where(and(eq(users.id, input.targetId), isNull(users.deletedAt)))
      .for("update");
    if (!target) {
      throw new AuthError("NOT_FOUND", 404, "Staff user not found.");
    }
    const [row] = await tx
      .update(users)
      .set({
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning(publicUserColumns);
    await tx.execute(
      sql`update users set must_change_password = true where id = ${target.id}`,
    );
    await tx.delete(sessions).where(eq(sessions.userId, target.id));
    return row!;
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.password_reset",
    entityType: "user",
    entityId: updated.id,
    after: { email: updated.email, mustChangePassword: true },
  });

  return { user: toPublicUser(updated, true), temporaryPassword };
}

export async function resetStaffTwoFactor(input: {
  actor: PublicUser;
  targetId: string;
}): Promise<PublicUser> {
  requireStaffManager(input.actor);
  if (input.targetId === input.actor.id) {
    throw new AuthError(
      "SELF_RESET_NOT_ALLOWED",
      400,
      "Use the break-glass recovery command on the server for your own 2FA.",
    );
  }

  const updated = await db.transaction(async (tx) => {
    const [target] = await tx
      .select(legacyUserColumns)
      .from(users)
      .where(and(eq(users.id, input.targetId), isNull(users.deletedAt)))
      .for("update");
    if (!target) {
      throw new AuthError("NOT_FOUND", 404, "Staff user not found.");
    }
    const [row] = await tx
      .update(users)
      .set({
        twoFactorEnabled: false,
        twoFactorSecretEncrypted: null,
        recoveryCodesEncrypted: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning(publicUserColumns);
    await tx.delete(sessions).where(eq(sessions.userId, target.id));
    return { row: row!, before: { twoFactorEnabled: target.twoFactorEnabled } };
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.two_factor_reset",
    entityType: "user",
    entityId: updated.row.id,
    before: updated.before,
    after: { email: updated.row.email, twoFactorEnabled: false },
  });

  return toPublicUser(updated.row, await getMustChangePassword(updated.row.id));
}

export async function listStaffAccounts(actor: PublicUser): Promise<
  Array<{
    id: string;
    name: string;
    email: string;
    role: StaffRole;
    status: "INVITED" | "ACTIVE" | "SUSPENDED";
    twoFactorEnabled: boolean;
    mustChangePassword: boolean;
    lastLoginAt: Date | null;
    createdAt: Date;
  }>
> {
  requireStaffManager(actor);
  const rows = await db
    .select({
      ...publicUserColumns,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(isNull(users.deletedAt))
    .orderBy(users.createdAt);
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      mustChangePassword: await getMustChangePassword(row.id),
    })),
  );
}

export async function listStaffAudit(actor: PublicUser, limit = 30): Promise<
  Array<{
    id: number;
    action: string;
    entityId: string;
    actorName: string | null;
    actorRole: StaffRole | null;
    after: Record<string, unknown> | null;
    createdAt: Date;
  }>
> {
  requireStaffManager(actor);
  const rows = await db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      entityId: auditLog.entityId,
      actorName: users.name,
      actorRole: auditLog.actorRole,
      after: auditLog.after,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.actorId, users.id))
    .where(
      inArray(auditLog.action, [
        "staff.created",
        "staff.updated",
        "staff.password_reset",
        "staff.two_factor_reset",
        "staff.sessions_revoked",
        "staff.invited",
        "staff.invitation_accepted",
      ]),
    )
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    after: (row.after ?? null) as Record<string, unknown> | null,
  }));
}

export async function activeOwnerCount(): Promise<number> {
  return countActiveOwners();
}
