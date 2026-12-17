import { describe, expect, it } from "vitest";
import {
  CART_NOTICE_MAX_LENGTH,
  CART_NOTICE_SETTING_KEY,
  DEFAULT_CART_NOTICE,
} from "@/lib/cart-notice";
import { cartNoticeUpdateSchema } from "@/modules/settings/schemas";

describe("cart notice settings", () => {
  it("uses the approved default notice and settings key", () => {
    expect(CART_NOTICE_SETTING_KEY).toBe("store.cart_notice");
    expect(DEFAULT_CART_NOTICE).toBe(
      "The selected delivery charge is non-refundable and must be paid even if you return the product at the time of delivery.",
    );
  });

  it("accepts English, Bangla and line breaks while trimming edges", () => {
    const parsed = cartNoticeUpdateSchema.parse({
      cartNotice:
        "  ডেলিভারি চার্জ ফেরতযোগ্য নয়।\nDelivery charge is non-refundable.  ",
    });
    expect(parsed.cartNotice).toBe(
      "ডেলিভারি চার্জ ফেরতযোগ্য নয়।\nDelivery charge is non-refundable.",
    );
  });

  it("rejects empty and oversized notices", () => {
    expect(
      cartNoticeUpdateSchema.safeParse({ cartNotice: "   " }).success,
    ).toBe(false);
    expect(
      cartNoticeUpdateSchema.safeParse({
        cartNotice: "x".repeat(CART_NOTICE_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });
});
