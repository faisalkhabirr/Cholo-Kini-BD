import { z } from "zod";
import { normalizeBdPhone } from "@/lib/phone";

export const MAX_QTY_PER_ITEM = 5;
export const MAX_CART_LINES = 20;

export const cartLineSchema = z.object({
  variantId: z.string().uuid(),
  qty: z.number().int().min(1).max(MAX_QTY_PER_ITEM),
});

export const quoteRequestSchema = z.object({
  items: z.array(cartLineSchema).min(1).max(MAX_CART_LINES),
  districtId: z.string().uuid().nullable().optional(),
});

export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

export const checkoutFormSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required.")
    .max(20, "Phone number is too long.")
    .refine((value) => normalizeBdPhone(value).ok, {
      message: "Enter a valid Bangladeshi mobile number, for example 01812 345678.",
    }),
  email: z
    .union([z.literal(""), z.string().trim().email("Enter a valid email address.")])
    .optional(),
  divisionId: z.string().uuid("Select a division."),
  districtId: z.string().uuid("Select a district."),
  upazilaId: z.string().uuid("Select an upazila or thana."),
  area: z.string().trim().min(2, "Enter your area.").max(120),
  addressLine: z
    .string()
    .trim()
    .min(5, "Enter your house, road, and block.")
    .max(300),
  landmark: z.string().trim().max(200).optional(),
  postcode: z
    .union([z.literal(""), z.string().trim().regex(/^\d{4}$/, "Use a 4-digit postcode.")])
    .optional(),
  note: z.string().trim().max(500).optional(),
});

export type CheckoutFormValues = z.infer<typeof checkoutFormSchema>;
