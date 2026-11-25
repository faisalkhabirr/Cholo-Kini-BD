import { z } from "zod";
import { ORDER_STATUSES, type OrderStatus } from "./state-machine";

export const orderStatusSchema = z.enum(ORDER_STATUSES);

export const adminOrderListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: orderStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export const orderTransitionSchema = z.object({
  toStatus: orderStatusSchema,
  expectedStatus: orderStatusSchema,
  note: z.string().trim().max(1000).optional(),
  reason: z.string().trim().max(500).optional(),
  courierName: z.string().trim().max(120).optional(),
  trackingCode: z.string().trim().max(120).optional(),
  returnCondition: z.enum(["sellable", "damaged"]).optional(),
});

export type OrderTransitionInput = z.infer<typeof orderTransitionSchema>;

export const orderNoteSchema = z.object({
  body: z.string().trim().min(1, "Write a note.").max(2000),
  isPinned: z.boolean().default(false),
});

export const shipByExtensionSchema = z.object({
  reason: z.string().trim().min(3, "Explain the extension.").max(500),
});

export type OrderNoteInput = z.infer<typeof orderNoteSchema>;

export function parseOrderStatus(value: string | undefined): OrderStatus | undefined {
  if (!value) return undefined;
  return ORDER_STATUSES.includes(value as OrderStatus)
    ? (value as OrderStatus)
    : undefined;
}
