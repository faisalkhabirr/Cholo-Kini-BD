import { db } from "@/db";
import { auditLog } from "@/db/schema/index";
import type { StaffRole } from "@/modules/auth/permissions";

export type AuditInput = {
  actorId: string | null;
  actorRole: StaffRole | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await db.insert(auditLog).values({
      actorId: input.actorId,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      before: input.before ?? null,
      after: input.after ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      requestId: input.requestId ?? null,
    });
  } catch (error) {
    // Audit failures must be visible, but should not turn a successful auth
    // action into a 500. The error is still captured by the runtime logger.
    console.error("Audit write failed", error instanceof Error ? error.message : error);
  }
}
