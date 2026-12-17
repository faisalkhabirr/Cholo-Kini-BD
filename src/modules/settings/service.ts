import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema/index";
import {
  CART_NOTICE_SETTING_KEY,
  DEFAULT_CART_NOTICE,
} from "@/lib/cart-notice";
import { recordAudit } from "@/modules/audit/service";
import type { PublicUser } from "@/modules/auth/service";

export const STOREFRONT_SETTINGS_CACHE_TAG = "storefront-settings";
const CART_NOTICE_DESCRIPTION = "Always-visible notice on cart, drawer and checkout";

function noticeFromValue(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_CART_NOTICE;
  const trimmed = value.trim();
  return trimmed || DEFAULT_CART_NOTICE;
}

export async function readCartNotice(): Promise<string> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, CART_NOTICE_SETTING_KEY))
    .limit(1);
  return noticeFromValue(row?.value);
}

export const getCachedCartNotice = unstable_cache(
  readCartNotice,
  ["storefront-cart-notice-v1"],
  { revalidate: 300, tags: [STOREFRONT_SETTINGS_CACHE_TAG] },
);

export async function updateCartNotice(input: {
  cartNotice: string;
  actor: PublicUser;
  meta?: { ip?: string | null; userAgent?: string | null };
}): Promise<string> {
  const next = input.cartNotice.trim();
  const before = await readCartNotice();
  const now = new Date();

  await db
    .insert(settings)
    .values({
      key: CART_NOTICE_SETTING_KEY,
      value: next,
      description: CART_NOTICE_DESCRIPTION,
      updatedBy: input.actor.id,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: settings.key,
      set: {
        value: next,
        description: CART_NOTICE_DESCRIPTION,
        updatedBy: input.actor.id,
        updatedAt: now,
      },
    });

  await recordAudit({
    actorId: input.actor.id,
    actorRole: input.actor.role,
    action: "settings.updated",
    entityType: "setting",
    entityId: CART_NOTICE_SETTING_KEY,
    before: { value: before },
    after: { value: next },
    ip: input.meta?.ip ?? null,
    userAgent: input.meta?.userAgent ?? null,
  });

  try {
    revalidateTag(STOREFRONT_SETTINGS_CACHE_TAG);
    revalidatePath("/", "layout");
  } catch {
    // Safe outside a Next.js request/static generation store (scripts/tests).
  }

  return next;
}
