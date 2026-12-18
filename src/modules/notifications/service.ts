import {
  and,
  asc,
  desc,
  eq,
  ilike,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import {
  emailOutbox,
  emailSuppressions,
  orderItems,
  orders,
} from "@/db/schema/index";
import { env } from "@/lib/env";
import { SUPPORT_EMAIL } from "@/lib/contact-server";
import { recordAudit } from "@/modules/audit/service";
import type { PublicUser } from "@/modules/auth/service";
import { createEmailProvider } from "./providers";
import type { EmailListQuery } from "./schemas";
import {
  renderOrderEmail,
  type EmailOrder,
  type EmailOrderItem,
} from "./templates";
import {
  EmailError,
  type EmailProvider,
} from "./types";

type ClaimedEmail = {
  id: string;
  orderId: string | null;
  toEmail: string;
  template: string;
  payload: Record<string, unknown>;
  attempts: number;
};

const MAX_ATTEMPTS = 5;
const LEASE_MS = 5 * 60 * 1000;

function backoffMs(attempts: number): number {
  return Math.min(60 * 60 * 1000, Math.max(1, attempts) * 2 * 60 * 1000);
}

async function markSuppressed(now: Date): Promise<number> {
  const result = await db.execute(sql`
    update email_outbox o
    set status = 'suppressed',
        last_error = 'Recipient is suppressed',
        next_attempt_at = ${now}
    where o.status in ('pending', 'failed')
      and exists (
        select 1 from email_suppressions s where s.email = o.to_email
      )
    returning o.id
  `);

  return result.rows?.length ?? 0;
}

async function claimDue(now: Date, limit: number): Promise<ClaimedEmail[]> {
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const result = await db.execute(sql`
    with due as (
      select id
      from email_outbox
      where status in ('pending', 'failed')
        and attempts < ${MAX_ATTEMPTS}
        and next_attempt_at <= ${now}
        and not exists (
          select 1 from email_suppressions s where s.email = email_outbox.to_email
        )
      order by created_at
      limit ${limit}
      for update skip locked
    )
    update email_outbox o
    set attempts = o.attempts + 1,
        next_attempt_at = ${leaseUntil},
        status = 'failed',
        last_error = coalesce(o.last_error, 'Send in progress')
    from due
    where o.id = due.id
    returning o.*
  `);

  const rows = (result.rows ?? []) as Array<{
    id: string;
    order_id: string | null;
    to_email: string;
    template: string;
    payload: Record<string, unknown>;
    attempts: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    orderId: row.order_id,
    toEmail: row.to_email,
    template: row.template,
    payload: row.payload ?? {},
    attempts: row.attempts,
  }));
}

function snapshotItem(item: {
  productSnapshot: Record<string, unknown>;
  sku: string;
  qty: number;
  lineTotalMinor: number;
}): EmailOrderItem {
  const snapshot = item.productSnapshot as {
    productName?: unknown;
    variantTitle?: unknown;
  };
  return {
    productName:
      typeof snapshot.productName === "string" ? snapshot.productName : item.sku,
    variantTitle:
      typeof snapshot.variantTitle === "string" ? snapshot.variantTitle : null,
    qty: item.qty,
    lineTotalMinor: item.lineTotalMinor,
  };
}

async function loadEmailOrder(orderId: string): Promise<EmailOrder | null> {
  const [order] = await db
    .select({
      orderNumber: orders.orderNumber,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      status: orders.status,
      subtotalMinor: orders.subtotalMinor,
      deliveryFeeMinor: orders.deliveryFeeMinor,
      totalMinor: orders.totalMinor,
      itemCount: orders.itemCount,
      addressLine: orders.addressLine,
      city: orders.city,
      postcode: orders.postcode,
      shippingMethod: orders.shippingMethod,
      divisionName: orders.divisionName,
      districtName: orders.districtName,
      upazilaName: orders.upazilaName,
      area: orders.area,
      cancelledReason: orders.cancelledReason,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) return null;

  const items = await db
    .select({
      productSnapshot: orderItems.productSnapshot,
      sku: orderItems.sku,
      qty: orderItems.qty,
      lineTotalMinor: orderItems.lineTotalMinor,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId))
    .orderBy(asc(orderItems.createdAt), asc(orderItems.sku));

  return {
    ...order,
    items: items.map(snapshotItem),
  };
}

export async function processEmailOutbox(options: {
  limit?: number;
  now?: Date;
  provider?: EmailProvider | null;
} = {}): Promise<{
  sent: number;
  failed: number;
  suppressed: number;
}> {
  const now = options.now ?? new Date();
  const limit = Math.min(Math.max(options.limit ?? 25, 1), 100);
  const suppressed = await markSuppressed(now);
  const provider =
    options.provider === undefined ? createEmailProvider() : options.provider;
  const from = env.EMAIL_FROM;

  if (!provider || !from) {
    return { sent: 0, failed: 0, suppressed };
  }

  const rows = await claimDue(now, limit);
  let sent = 0;
  let failed = 0;

  for (const row of rows) {
    try {
      const order = row.orderId ? await loadEmailOrder(row.orderId) : null;
      if (!order) {
        throw new EmailError(
          "ORDER_MISSING",
          409,
          "The order for this email no longer exists.",
        );
      }

      const message = renderOrderEmail({
        template: row.template,
        order,
        to: row.toEmail,
        from,
        storeName: env.STORE_NAME,
        appUrl: env.APP_URL,
        replyTo: env.EMAIL_REPLY_TO ?? SUPPORT_EMAIL,
      });
      message.idempotencyKey = row.id;

      const result = await provider.send(message);

      await db
        .update(emailOutbox)
        .set({
          status: "sent",
          sentAt: new Date(),
          providerMessageId: result.providerMessageId,
          lastError: null,
        })
        .where(eq(emailOutbox.id, row.id));
      sent += 1;
    } catch (error) {
      const message =
        error instanceof EmailError
          ? error.message
          : "The email provider failed.";
      const finalAttempt = row.attempts >= MAX_ATTEMPTS;

      await db
        .update(emailOutbox)
        .set({
          status: "failed",
          lastError: message,
          nextAttemptAt: finalAttempt
            ? new Date(now.getTime() + 24 * 60 * 60 * 1000)
            : new Date(now.getTime() + backoffMs(row.attempts)),
        })
        .where(eq(emailOutbox.id, row.id));
      failed += 1;
    }
  }

  return { sent, failed, suppressed };
}

export type AdminEmailRow = {
  id: string;
  toEmail: string;
  template: string;
  status: string;
  attempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  providerMessageId: string | null;
  orderId: string | null;
  orderNumber: string | null;
  createdAt: Date;
  sentAt: Date | null;
};

export async function listEmailOutboxAdmin(query: EmailListQuery): Promise<{
  items: AdminEmailRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}> {
  const conditions: SQL[] = [];
  if (query.status) conditions.push(eq(emailOutbox.status, query.status));
  if (query.q) {
    const pattern = `%${query.q}%`;
    const search = or(
      ilike(emailOutbox.toEmail, pattern),
      ilike(orders.orderNumber, pattern),
      ilike(emailOutbox.template, pattern),
    );
    if (search) conditions.push(search);
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const offset = (query.page - 1) * query.pageSize;

  const [rows, totalRows] = await Promise.all([
    db
      .select({
        id: emailOutbox.id,
        toEmail: emailOutbox.toEmail,
        template: emailOutbox.template,
        status: emailOutbox.status,
        attempts: emailOutbox.attempts,
        nextAttemptAt: emailOutbox.nextAttemptAt,
        lastError: emailOutbox.lastError,
        providerMessageId: emailOutbox.providerMessageId,
        orderId: emailOutbox.orderId,
        orderNumber: orders.orderNumber,
        createdAt: emailOutbox.createdAt,
        sentAt: emailOutbox.sentAt,
      })
      .from(emailOutbox)
      .leftJoin(orders, eq(emailOutbox.orderId, orders.id))
      .where(where)
      .orderBy(desc(emailOutbox.createdAt))
      .limit(query.pageSize)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(emailOutbox)
      .leftJoin(orders, eq(emailOutbox.orderId, orders.id))
      .where(where),
  ]);

  const total = totalRows[0]?.total ?? 0;
  return {
    items: rows,
    total,
    page: query.page,
    pageSize: query.pageSize,
    pageCount: Math.ceil(total / query.pageSize),
  };
}

export async function resendEmailById(input: {
  id: string;
  actor: PublicUser;
  meta?: { ip: string | null; userAgent: string | null };
}): Promise<void> {
  const [row] = await db
    .select({
      id: emailOutbox.id,
      toEmail: emailOutbox.toEmail,
      template: emailOutbox.template,
    })
    .from(emailOutbox)
    .where(eq(emailOutbox.id, input.id))
    .limit(1);

  if (!row) {
    throw new EmailError("EMAIL_NOT_FOUND", 404, "Email not found.");
  }

  const [suppression] = await db
    .select({ email: emailSuppressions.email })
    .from(emailSuppressions)
    .where(eq(emailSuppressions.email, row.toEmail))
    .limit(1);

  if (suppression) {
    throw new EmailError(
      "EMAIL_SUPPRESSED",
      409,
      "This recipient is suppressed after a bounce or complaint.",
    );
  }

  await db
    .update(emailOutbox)
    .set({
      status: "pending",
      attempts: 0,
      nextAttemptAt: new Date(),
      lastError: null,
      providerMessageId: null,
      sentAt: null,
    })
    .where(eq(emailOutbox.id, input.id));

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "email.requeued",
    entityType: "email_outbox",
    entityId: input.id,
    after: { template: row.template },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });
}

export type ResendWebhookEvent = {
  type: string;
  data?: {
    email_id?: string;
    to?: string[] | string;
    [key: string]: unknown;
  };
};

export async function applyEmailProviderEvent(
  event: ResendWebhookEvent,
): Promise<{ handled: boolean }> {
  const type = event.type;
  if (!["email.bounced", "email.complained", "email.failed"].includes(type)) {
    return { handled: false };
  }

  const providerMessageId = event.data?.email_id;
  const recipients = Array.isArray(event.data?.to)
    ? event.data?.to
    : event.data?.to
      ? [event.data.to]
      : [];

  let row: { id: string; toEmail: string } | null = null;
  if (providerMessageId) {
    const [found] = await db
      .select({ id: emailOutbox.id, toEmail: emailOutbox.toEmail })
      .from(emailOutbox)
      .where(eq(emailOutbox.providerMessageId, providerMessageId))
      .limit(1);
    row = found ?? null;
  }

  const reason =
    type === "email.complained"
      ? "complained"
      : type === "email.bounced"
        ? "bounced"
        : "failed";

  if (row) {
    await db
      .update(emailOutbox)
      .set({
        status: type === "email.failed" ? "failed" : "bounced",
        lastError:
          type === "email.failed"
            ? "Provider reported a delivery failure."
            : `Provider reported ${reason}.`,
      })
      .where(eq(emailOutbox.id, row.id));
  }

  if (type === "email.bounced" || type === "email.complained") {
    const addresses = [...new Set([row?.toEmail, ...recipients].filter(Boolean))];
    for (const email of addresses) {
      await db
        .insert(emailSuppressions)
        .values({
          email: email!,
          reason,
          provider: "resend",
        })
        .onConflictDoUpdate({
          target: emailSuppressions.email,
          set: {
            reason,
            provider: "resend",
            updatedAt: new Date(),
          },
        });
    }
  }

  await recordAudit({
    actorId: null,
    actorRole: null,
    action: `email.${reason}`,
    entityType: "email_outbox",
    entityId: row?.id ?? providerMessageId ?? "unknown",
    after: { event: type },
  });

  return { handled: true };
}
