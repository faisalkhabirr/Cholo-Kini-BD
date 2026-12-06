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

const emptyToNull = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => {
    if (typeof value === "string" && value.trim() === "") return null;
    return value;
  }, schema.nullable().optional());

export const orderDetailsUpdateSchema = z.object({
  version: z.coerce.number().int().min(0),
  customerName: z.string().trim().min(2, "Enter the customer's name.").max(80),
  customerPhone: z.string().trim().min(1, "Enter a phone number.").max(20),
  customerEmail: emptyToNull(z.string().trim().max(254).email("Enter a valid email address.")),
  divisionId: z.string().uuid("Choose a division."),
  districtId: z.string().uuid("Choose a district."),
  upazilaId: z.string().uuid("Choose a thana."),
  area: emptyToNull(z.string().trim().max(80)),
  addressLine: z.string().trim().min(5, "Enter the full address.").max(200),
  landmark: emptyToNull(z.string().trim().max(120)),
  postcode: emptyToNull(z.string().trim().regex(/^\d{4}$/, "Postcode is 4 digits.")),
  reason: z.string().trim().min(3, "Say why the details changed.").max(200),
});

export type OrderDetailsUpdateInput = z.infer<typeof orderDetailsUpdateSchema>;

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
