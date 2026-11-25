import { and, eq, gt, isNull, sql } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/db";
import { sessions, staffInvitations, users } from "@/db/schema/index";
import { recordAudit } from "@/modules/audit/service";
import { PENDING_2FA_TTL_SECONDS, SESSION_TTL_SECONDS } from "./constants";
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateSessionToken,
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
import type { StaffRole } from "./permissions";

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  status: "INVITED" | "ACTIVE" | "SUSPENDED";
  twoFactorEnabled: boolean;
  lastLoginAt: Date | null;
};

export type RequestMeta = {
  ip: string | null;
  userAgent: string | null;
};

type FullUser = typeof users.$inferSelect;

function toPublicUser(user: FullUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    twoFactorEnabled: user.twoFactorEnabled,
    lastLoginAt: user.lastLoginAt,
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function findUserByEmail(email: string): Promise<FullUser | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, normalizeEmail(email)), isNull(users.deletedAt)))
    .limit(1);
  return user ?? null;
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
    user: toPublicUser(user),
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
      session: sessions,
      user: users,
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

  if (!row || !row.user.twoFactorEnabled || !row.user.twoFactorSecretEncrypted) {
    return null;
  }

  let valid = false;
  try {
    valid = await verifyTotp(
      decryptSecret(row.user.twoFactorSecretEncrypted),
      input.code,
    );
  } catch {
    valid = false;
  }

  let usedRecoveryCode = false;
  if (!valid && row.user.recoveryCodesEncrypted) {
    try {
      const hashes = JSON.parse(decryptSecret(row.user.recoveryCodesEncrypted)) as string[];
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
          .where(eq(users.id, row.user.id));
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
    .where(eq(sessions.id, row.session.id));

  await db
    .update(users)
    .set({ lastLoginAt: new Date(), updatedAt: new Date() })
    .where(eq(users.id, row.user.id));

  await recordAudit({
    actorId: row.user.id,
    actorRole: row.user.role,
    action: usedRecoveryCode ? "auth.2fa_recovery_used" : "auth.2fa_verified",
    entityType: "user",
    entityId: row.user.id,
    ip: input.meta.ip,
    userAgent: input.meta.userAgent,
  });

  return {
    token: input.token,
    user: toPublicUser(row.user),
    expiresAt,
  };
}

export async function getSessionUser(token: string): Promise<PublicUser | null> {
  const tokenHash = hashToken(token);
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
        gt(sessions.expiresAt, new Date()),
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

    const [created] = await tx
      .insert(users)
      .values({
        name: input.name,
        email,
        emailVerified: true,
        passwordHash,
        role: "OWNER",
        status: "ACTIVE",
        twoFactorSecretEncrypted: encryptSecret(secret),
        twoFactorEnabled: true,
        recoveryCodesEncrypted: encryptSecret(
          JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
        ),
      })
      .returning();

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
    const [user] = await tx
      .insert(users)
      .values({
        name: input.name.trim(),
        email,
        emailVerified: true,
        passwordHash,
        role: invitation.role,
        status: "ACTIVE",
        twoFactorSecretEncrypted: encryptSecret(secret),
        twoFactorEnabled: true,
        recoveryCodesEncrypted: encryptSecret(
          JSON.stringify(recoveryCodes.map(hashRecoveryCode)),
        ),
      })
      .returning();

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
  const updated = await db.transaction(async (tx) => {
    const [target] = await tx
      .select()
      .from(users)
      .where(eq(users.id, input.targetId))
      .for("update");

    if (!target) {
      throw new AuthError("NOT_FOUND", 404, "Staff user not found.");
    }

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

    const [row] = await tx
      .update(users)
      .set({
        role: input.role ?? target.role,
        status: input.status ?? target.status,
        updatedAt: new Date(),
      })
      .where(eq(users.id, input.targetId))
      .returning();

    await tx.delete(sessions).where(eq(sessions.userId, input.targetId));

    return row;
  });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "staff.updated",
    entityType: "user",
    entityId: updated.id,
    after: { role: updated.role, status: updated.status },
  });

  return toPublicUser(updated);
}

export async function resetSessions(input: {
  actor: PublicUser;
  targetId: string;
}): Promise<void> {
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
    .select()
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
    .select()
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

export async function activeOwnerCount(): Promise<number> {
  return countActiveOwners();
}
