import { z } from "zod";
import { CART_NOTICE_MAX_LENGTH } from "@/lib/cart-notice";

export const cartNoticeUpdateSchema = z.object({
  cartNotice: z
    .string()
    .trim()
    .min(1, "Enter a notice message.")
    .max(
      CART_NOTICE_MAX_LENGTH,
      `Notice must be ${CART_NOTICE_MAX_LENGTH} characters or fewer.`,
    ),
});

export type CartNoticeUpdateInput = z.infer<typeof cartNoticeUpdateSchema>;
