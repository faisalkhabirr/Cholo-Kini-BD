import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PublicUser } from "@/modules/auth/service";
import type { CheckoutOrderInput } from "@/modules/checkout/schemas";
import { createOrder } from "@/modules/checkout/service";
import {
  applyEmailProviderEvent,
  processEmailOutbox,
  resendEmailById,
} from "@/modules/notifications/service";
import { EmailError, type EmailMessage, type EmailProvider } from "@/modules/notifications/types";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  : null;

const suffix = randomUUID().slice(0, 8);
const ids = {
  division: randomUUID(),
  district: randomUUID(),
  upazila: randomUUID(),
  category: randomUUID(),
  product: randomUUID(),
  variant: randomUUID(),
  owner: randomUUID(),
};

const owner: PublicUser = {
  id: ids.owner,
  name: "Email Owner",
  email: `email-owner-${suffix}@test.local`,
  role: "OWNER",
  status: "ACTIVE",
  twoFactorEnabled: false,
  mustChangePassword: false,
  lastLoginAt: null,
};

const emails = {
  buyer: `buyer-${suffix}@email.test.local`,
  suppressed: `suppressed-${suffix}@email.test.local`,
  fail: `fail-${suffix}@email.test.local`,
};

const orderKeys: string[] = [];
const orderIds: string[] = [];

function orderInput(email: string): CheckoutOrderInput {
  return {
    items: [{ variantId: ids.variant, qty: 1 }],
    customer: {
      name: "Email Test Customer",
      phone: "01812345678",
      email,
    },
    address: {
      addressLine: "House 1, Road 2",
      city: "Chattogram",
      postcode: "4100",
    },
    shippingMethod: "inside_ctg",
    turnstileToken: "test-token",
  };
}

async function seedOrder(email: string): Promise<{ id: string; key: string }> {
  const key = randomUUID();
  orderKeys.push(key);
  const result = await createOrder({
    ...orderInput(email),
    idempotencyKey: key,
    meta: { ip: null, userAgent: "vitest" },
  });
  const { rows } = await pool!.query<{ id: string }>(
    `select id from orders where order_number = $1`,
    [result.orderNumber],
  );
  const id = rows[0]!.id;
  orderIds.push(id);
  return { id, key };
}

async function outboxFor(orderId: string) {
  const { rows } = await pool!.query<{
    id: string;
    status: string;
    attempts: number;
    provider_message_id: string | null;
    last_error: string | null;
    next_attempt_at: Date;
  }>(`select * from email_outbox where order_id = $1`, [orderId]);
  return rows[0]!;
}

function mockProvider(sent: EmailMessage[]): EmailProvider {
  return {
    name: "mock",
    async send(message) {
      sent.push(message);
      return {
        provider: "mock",
        providerMessageId: `mock-${randomUUID()}`,
      };
    },
  };
}

async function seed() {
  await pool!.query(
    `insert into divisions (id, name, code) values ($1, $2, $3)`,
    [ids.division, `Email Division ${suffix}`, `EM-${suffix}`],
  );
  await pool!.query(
    `insert into districts (id, division_id, name, code) values ($1, $2, $3, $4)`,
    [ids.district, ids.division, `Email District ${suffix}`, `EMD-${suffix}`],
  );
  await pool!.query(
    `insert into upazilas (id, district_id, name, code) values ($1, $2, $3, $4)`,
    [ids.upazila, ids.district, `Email Upazila ${suffix}`, `EMU-${suffix}`],
  );
  await pool!.query(
    `insert into delivery_rates (district_id, fee_minor, free_over_minor, is_active)
     values ($1, 8000, 500000, true)`,
    [ids.district],
  );
  await pool!.query(
    `insert into categories (id, name, slug) values ($1, $2, $3)`,
    [ids.category, `Email ${suffix}`, `email-${suffix}`],
  );
  await pool!.query(
    `insert into products (id, category_id, name, slug, status, published_at)
     values ($1, $2, $3, $4, 'ACTIVE', now())`,
    [ids.product, ids.category, `Email product ${suffix}`, `email-product-${suffix}`],
  );
  await pool!.query(
    `insert into product_variants
       (id, product_id, sku, title, options, option_signature, price_minor, is_active)
     values ($1, $2, $3, 'Default', '{}'::jsonb, 'default', 100000, true)`,
    [ids.variant, ids.product, `EMAIL-${suffix}`],
  );
  await pool!.query(
    `insert into inventory (variant_id, on_hand, reserved) values ($1, 20, 0)`,
    [ids.variant],
  );
  await pool!.query(
    `insert into users (id, name, email, password_hash, role, status)
     values ($1, $2, $3, 'not-a-real-hash', 'OWNER', 'ACTIVE')`,
    [owner.id, owner.name, owner.email],
  );
}

async function cleanup() {
  if (orderKeys.length > 0) {
    const orderIdsSql = `select id from orders where idempotency_key = any($1::text[])`;
    await pool!.query(
      `delete from stock_ledger where order_id in (${orderIdsSql})`,
      [orderKeys],
    );
    const { rows: outboxRows } = await pool!.query<{ id: string }>(
      `select id from email_outbox where order_id in (${orderIdsSql})`,
      [orderKeys],
    );
    const outboxIds = outboxRows.map((row) => row.id);

    if (orderIds.length > 0) {
      await pool!.query(`delete from audit_log where entity_id = any($1::text[])`, [
        orderIds,
      ]);
    }
    if (outboxIds.length > 0) {
      await pool!.query(`delete from audit_log where entity_id = any($1::text[])`, [
        outboxIds,
      ]);
    }

    await pool!.query(`delete from email_outbox where order_id in (${orderIdsSql})`, [
      orderKeys,
    ]);
    await pool!.query(`delete from orders where idempotency_key = any($1::text[])`, [
      orderKeys,
    ]);
  }

  await pool!.query(`delete from email_suppressions where email = any($1::citext[])`, [
    [emails.buyer, emails.suppressed, emails.fail],
  ]);
  await pool!.query(`delete from products where id = $1`, [ids.product]);
  await pool!.query(`delete from categories where id = $1`, [ids.category]);
  await pool!.query(`delete from delivery_rates where district_id = $1`, [ids.district]);
  await pool!.query(`delete from upazilas where id = $1`, [ids.upazila]);
  await pool!.query(`delete from districts where id = $1`, [ids.district]);
  await pool!.query(`delete from divisions where id = $1`, [ids.division]);
  await pool!.query(`delete from users where id = $1`, [ids.owner]);
}

describe.skipIf(!runIntegration)("email outbox", () => {
  beforeAll(async () => {
    await seed();
  });

  afterAll(async () => {
    await cleanup();
    await pool?.end();
  });

  it("sends a confirmation once and marks the outbox sent", async () => {
    const order = await seedOrder(emails.buyer);
    const sent: EmailMessage[] = [];
    const provider = mockProvider(sent);

    const first = await processEmailOutbox({ provider, now: new Date() });
    expect(first.sent).toBeGreaterThanOrEqual(1);
    expect(sent.some((message) => message.to === emails.buyer)).toBe(true);

    const row = await outboxFor(order.id);
    expect(row.status).toBe("sent");
    expect(row.attempts).toBe(1);
    expect(row.provider_message_id).not.toBeNull();

    const confirmation = sent.find((message) => message.to === emails.buyer)!;
    expect(confirmation.subject).toContain("received");
    expect(confirmation.html).toContain("/track?order=");
    expect(confirmation.html).not.toMatch(/on_hand|reserved/i);

    const second = await processEmailOutbox({ provider, now: new Date() });
    expect(second.sent).toBe(0);
    expect(sent.filter((message) => message.to === emails.buyer)).toHaveLength(1);
  });

  it("suppresses recipients with a suppression record", async () => {
    await pool!.query(
      `insert into email_suppressions (email, reason, provider)
       values ($1, 'previous bounce', 'test')`,
      [emails.suppressed],
    );
    const order = await seedOrder(emails.suppressed);
    const sent: EmailMessage[] = [];

    const result = await processEmailOutbox({
      provider: mockProvider(sent),
      now: new Date(),
    });

    expect(result.suppressed).toBeGreaterThanOrEqual(1);
    expect(sent.some((message) => message.to === emails.suppressed)).toBe(false);
    expect((await outboxFor(order.id)).status).toBe("suppressed");
  });

  it("retries a failed send with backoff", async () => {
    const order = await seedOrder(emails.fail);
    let failOnce = true;
    const sent: EmailMessage[] = [];
    const provider: EmailProvider = {
      name: "mock",
      async send(message) {
        if (message.to === emails.fail && failOnce) {
          failOnce = false;
          throw new EmailError("MOCK_FAILED", 502, "Mock provider failed.");
        }
        sent.push(message);
        return { provider: "mock", providerMessageId: `mock-${randomUUID()}` };
      },
    };

    const now = new Date();
    const first = await processEmailOutbox({ provider, now });
    expect(first.failed).toBeGreaterThanOrEqual(1);
    const failed = await outboxFor(order.id);
    expect(failed.status).toBe("failed");
    expect(failed.attempts).toBe(1);
    expect(failed.next_attempt_at.getTime()).toBeGreaterThan(now.getTime());

    const retryAt = new Date(now.getTime() + 5 * 60 * 1000);
    await processEmailOutbox({ provider, now: retryAt });
    const retried = await outboxFor(order.id);
    expect(retried.status).toBe("sent");
    expect(retried.attempts).toBe(2);
  });

  it("requeues a sent email from the admin", async () => {
    const order = await seedOrder(emails.fail);
    const sent: EmailMessage[] = [];
    const provider = mockProvider(sent);
    await processEmailOutbox({ provider, now: new Date() });

    const row = await outboxFor(order.id);
    await resendEmailById({
      id: row.id,
      actor: owner,
      meta: { ip: null, userAgent: "vitest" },
    });

    const requeued = await outboxFor(order.id);
    expect(requeued.status).toBe("pending");
    expect(requeued.attempts).toBe(0);

    await processEmailOutbox({ provider, now: new Date(Date.now() + 60_000) });
    expect((await outboxFor(order.id)).status).toBe("sent");

    const { rows: audit } = await pool!.query<{ count: number }>(
      `select count(*)::int as count from audit_log where entity_id = $1 and action = 'email.requeued'`,
      [row.id],
    );
    expect(audit[0]!.count).toBe(1);
  });

  it("applies a bounce webhook and suppresses the recipient", async () => {
    const order = await seedOrder(emails.buyer);
    const sent: EmailMessage[] = [];
    await processEmailOutbox({ provider: mockProvider(sent), now: new Date() });
    const row = await outboxFor(order.id);

    const result = await applyEmailProviderEvent({
      type: "email.bounced",
      data: {
        email_id: row.provider_message_id!,
        to: [emails.buyer],
      },
    });
    expect(result.handled).toBe(true);

    expect((await outboxFor(order.id)).status).toBe("bounced");
    const { rows: suppression } = await pool!.query<{ reason: string }>(
      `select reason from email_suppressions where email = $1`,
      [emails.buyer],
    );
    expect(suppression[0]?.reason).toBe("bounced");

    await expect(
      resendEmailById({
        id: row.id,
        actor: owner,
        meta: { ip: null, userAgent: "vitest" },
      }),
    ).rejects.toMatchObject({ code: "EMAIL_SUPPRESSED", status: 409 });
  });
});
