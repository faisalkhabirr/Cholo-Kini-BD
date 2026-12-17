import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import type { PublicUser } from "@/modules/auth/service";
import {
  CART_NOTICE_SETTING_KEY,
  DEFAULT_CART_NOTICE,
} from "@/lib/cart-notice";
import { readCartNotice, updateCartNotice } from "@/modules/settings/service";

const runIntegration = process.env.RUN_INTEGRATION === "1";
const pool = runIntegration
  ? new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  : null;

let actor: PublicUser;

describe.skipIf(!runIntegration)("store settings", () => {
  beforeAll(async () => {
    const userId = randomUUID();
    const suffix = randomUUID().slice(0, 8);
    await pool!.query(
      `insert into users
         (id, name, email, email_verified, password_hash, role, status)
       values ($1, 'Settings Test Owner', $2, true, 'test', 'OWNER', 'ACTIVE')`,
      [userId, `settings-${suffix}@test.local`],
    );
    actor = {
      id: userId,
      name: "Settings Test Owner",
      email: `settings-${suffix}@test.local`,
      role: "OWNER",
      status: "ACTIVE",
      twoFactorEnabled: false,
      mustChangePassword: false,
      lastLoginAt: null,
    };
  });

  afterAll(async () => {
    await pool!.query(`delete from audit_log where actor_id = $1`, [actor.id]);
    await pool!.query(`delete from settings where key = $1`, [
      CART_NOTICE_SETTING_KEY,
    ]);
    await pool!.query(`delete from users where id = $1`, [actor.id]);
    await pool?.end();
  });

  it("returns the default notice when no setting row exists", async () => {
    await pool!.query(`delete from settings where key = $1`, [
      CART_NOTICE_SETTING_KEY,
    ]);
    expect(await readCartNotice()).toBe(DEFAULT_CART_NOTICE);
  });

  it("saves Bangla notice text and writes an audit row", async () => {
    const bangla =
      "ডেলিভারি চার্জ ফেরতযোগ্য নয় এবং পণ্য ফেরত দিলেও পরিশোধ করতে হবে।";
    const saved = await updateCartNotice({ cartNotice: bangla, actor });
    expect(saved).toBe(bangla);
    expect(await readCartNotice()).toBe(bangla);

    const row = await pool!.query<{ value: unknown; updated_by: string }>(
      `select value, updated_by from settings where key = $1`,
      [CART_NOTICE_SETTING_KEY],
    );
    expect(row.rows[0]).toEqual({ value: bangla, updated_by: actor.id });

    const audit = await pool!.query<{
      action: string;
      entity_type: string;
      entity_id: string;
      after: { value: string };
    }>(
      `select action, entity_type, entity_id, after from audit_log
       where actor_id = $1 and action = 'settings.updated'
       order by created_at desc limit 1`,
      [actor.id],
    );
    expect(audit.rows[0]).toMatchObject({
      action: "settings.updated",
      entity_type: "setting",
      entity_id: CART_NOTICE_SETTING_KEY,
      after: { value: bangla },
    });
  });
});
