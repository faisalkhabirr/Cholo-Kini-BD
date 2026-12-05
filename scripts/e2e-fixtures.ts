import "dotenv/config";
import { Pool } from "pg";
import { hashPassword } from "../src/modules/auth/crypto";

export const E2E = {
  productSlug: "e2e-test-product",
  sku: "E2E-SKU",
  categorySlug: "e2e-test-category",
  password: "E2E-Password-123!",
  moderatorEmail: "e2e-moderator@cholokini.test",
  workerEmail: "e2e-worker@cholokini.test",
  managerEmail: "e2e-manager@cholokini.test",
  phone: "01999999999",
} as const;

let pool: Pool | null = null;

function getPool(): Pool {
  if (process.env.NODE_ENV === "production") {
    throw new Error("E2E fixtures must not run with NODE_ENV=production");
  }
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required for E2E fixtures");
    pool = new Pool({ connectionString, max: 2 });
  }
  return pool;
}

export async function closeE2EFixtures(): Promise<void> {
  await pool?.end();
  pool = null;
}

async function removeOrdersForVariant(variantId: string): Promise<void> {
  const db = getPool();
  const { rows } = await db.query<{ id: string }>(
    `select distinct o.id
     from orders o
     join order_items oi on oi.order_id = o.id
     where oi.variant_id = $1`,
    [variantId],
  );
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return;

  await db.query(`delete from stock_ledger where order_id = any($1::uuid[])`, [ids]);
  await db.query(`delete from email_outbox where order_id = any($1::uuid[])`, [ids]);
  await db.query(`delete from audit_log where entity_id = any($1::text[])`, [ids]);
  await db.query(`delete from orders where id = any($1::uuid[])`, [ids]);
}

export async function prepareE2EFixtures(): Promise<void> {
  const db = getPool();
  const passwordHash = await hashPassword(E2E.password);

  const { rows: categoryRows } = await db.query<{ id: string }>(
    `insert into categories (name, slug)
     values ('E2E Category', $1)
     on conflict (slug) do update set name = excluded.name, deleted_at = null
     returning id`,
    [E2E.categorySlug],
  );
  const categoryId = categoryRows[0]!.id;

  const { rows: productRows } = await db.query<{ id: string }>(
    `insert into products (category_id, name, slug, brand, short_description, status, published_at)
     values ($1, 'E2E Test Product', $2, 'E2E', 'Browser test product', 'ACTIVE', now())
     on conflict (slug) do update set
       category_id = excluded.category_id,
       name = excluded.name,
       status = 'ACTIVE',
       deleted_at = null,
       published_at = coalesce(products.published_at, now())
     returning id`,
    [categoryId, E2E.productSlug],
  );
  const productId = productRows[0]!.id;

  const { rows: variantRows } = await db.query<{ id: string }>(
    `insert into product_variants
       (product_id, sku, title, options, option_signature, price_minor, is_active, sort_order)
     values ($1, $2, 'Default', '{}'::jsonb, 'default', 100000, true, 0)
     on conflict (sku) do update set
       product_id = excluded.product_id,
       price_minor = excluded.price_minor,
       is_active = true
     returning id`,
    [productId, E2E.sku],
  );
  const variantId = variantRows[0]!.id;

  // A real image lets the PDP exercise the gallery and the LCP hint. The
  // files live in public/e2e/product; baseUrl "" resolves to same-origin.
  await db.query(`delete from product_images where product_id = $1`, [productId]);
  await db.query(
    `insert into product_images
       (product_id, r2_key, base_url, alt, width, height, sort_order, is_primary)
     values ($1, 'e2e/product/original.webp', '', 'E2E Test Product', 800, 1024, 0, true)`,
    [productId],
  );

  await removeOrdersForVariant(variantId);
  await db.query(`delete from stock_ledger where variant_id = $1`, [variantId]);
  await db.query(
    `insert into inventory (variant_id, on_hand, reserved, low_stock_threshold)
     values ($1, 1000, 0, 5)
     on conflict (variant_id) do update set
       on_hand = 1000,
       reserved = 0,
       low_stock_threshold = 5,
       version = inventory.version + 1`,
    [variantId],
  );
  await db.query(
    `insert into stock_ledger
       (variant_id, type, qty, on_hand_delta, reserved_delta, reason, idempotency_key)
     values ($1, 'initial', 1000, 1000, 0, 'E2E opening stock', $2)`,
    [variantId, `initial:${variantId}`],
  );

  for (const [email, role, name] of [
    [E2E.moderatorEmail, "MODERATOR", "E2E Moderator"],
    [E2E.workerEmail, "WORKER", "E2E Worker"],
    [E2E.managerEmail, "MANAGER", "E2E Manager"],
  ] as const) {
    await db.query(
      `insert into users
         (name, email, password_hash, role, status, email_verified, two_factor_enabled)
       values ($1, $2, $3, $4, 'ACTIVE', true, false)
       on conflict (email) do update set
         name = excluded.name,
         password_hash = excluded.password_hash,
         role = excluded.role,
         status = 'ACTIVE',
         email_verified = true,
         two_factor_enabled = false,
         deleted_at = null`,
      [name, email, passwordHash, role],
    );
  }
}

export async function cleanupE2EFixtures(): Promise<void> {
  const db = getPool();
  const { rows: productRows } = await db.query<{ id: string }>(
    `select id from products where slug = $1`,
    [E2E.productSlug],
  );
  const productId = productRows[0]?.id;

  if (productId) {
    const { rows: variantRows } = await db.query<{ id: string }>(
      `select id from product_variants where product_id = $1`,
      [productId],
    );
    for (const variant of variantRows) {
      await removeOrdersForVariant(variant.id);
      await db.query(`delete from stock_ledger where variant_id = $1`, [variant.id]);
    }
    await db.query(`delete from products where id = $1`, [productId]);
  }

  // products.category_id is NOT NULL with ON DELETE RESTRICT, and a manual
  // admin session may have filed an unrelated product under this category.
  // Only remove the fixture category when nothing else references it; moving
  // someone else's product would silently rewrite their data.
  const { rowCount } = await db.query(
    `delete from categories
      where slug = $1
        and not exists (
          select 1 from products where products.category_id = categories.id
        )`,
    [E2E.categorySlug],
  );
  if (rowCount === 0) {
    console.warn(
      `[e2e] kept category "${E2E.categorySlug}": products still reference it`,
    );
  }
  await db.query(`delete from users where email = any($1::citext[])`, [
    [E2E.moderatorEmail, E2E.workerEmail, E2E.managerEmail],
  ]);
}
