import { z } from "zod";

export const inventoryListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  lowStock: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type InventoryListQuery = z.infer<typeof inventoryListQuerySchema>;

export const stockAdjustmentSchema = z
  .object({
    delta: z
      .number()
      .int("Use whole units.")
      .refine((value) => value !== 0, "The delta cannot be zero.")
      .refine(
        (value) => Math.abs(value) <= 1_000_000,
        "The adjustment is too large.",
      ),
    reason: z.string().trim().min(3, "Explain the adjustment.").max(500),
    type: z.enum(["restock", "adjustment", "damage"]),
  })
  .superRefine((value, ctx) => {
    if (value.delta > 0 && value.type !== "restock") {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "Positive adjustments must use restock.",
      });
    }
    if (value.delta < 0 && value.type === "restock") {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "Negative adjustments cannot use restock.",
      });
    }
  });

export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;

export const adjustmentIdempotencySchema = z.string().uuid();
