import { z } from "zod";
import { normalizeBdPhone } from "@/lib/phone";
import { SHIPPING_METHOD_IDS } from "@/lib/shipping";

export const MAX_QTY_PER_ITEM = 5;
export const MAX_CART_LINES = 20;

export const cartLineSchema = z.object({
  variantId: z.string().uuid(),
  qty: z.number().int().min(1).max(MAX_QTY_PER_ITEM),
});

export const quoteRequestSchema = z.object({
  items: z.array(cartLineSchema).min(1).max(MAX_CART_LINES),
  shippingMethod: z.enum(SHIPPING_METHOD_IDS).nullable().optional(),
});

export type QuoteRequest = z.infer<typeof quoteRequestSchema>;

export const customerEmailSchema = z
  .string()
  .trim()
  .min(1, "Email address is required.")
  .max(254, "Email address is too long.")
  .email("Enter a valid email address.")
  .transform((value) => value.toLowerCase());

export const customerPhoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required.")
  .max(20, "Phone number is too long.")
  .refine((value) => normalizeBdPhone(value).ok, {
    message: "Enter a valid Bangladeshi mobile number, for example 01812 345678.",
  });

const optionalPostcode = z
  .union([z.literal(""), z.string().trim().regex(/^\d{4}$/, "Use a 4-digit postcode.")])
  .optional();

const optionalText = (max: number) =>
  z.union([z.literal(""), z.string().trim().max(max)]).optional();

export const checkoutFormSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  email: customerEmailSchema,
  addressLine: z
    .string()
    .trim()
    .min(5, "Enter your full delivery address.")
    .max(300),
  city: z.string().trim().min(2, "Enter your city.").max(100),
  postcode: optionalPostcode,
  phone: customerPhoneSchema,
  shippingMethod: z.enum(SHIPPING_METHOD_IDS, "Choose a shipping method."),
  note: optionalText(500),
});

export type CheckoutFormValues = z.infer<typeof checkoutFormSchema>;

export const checkoutAttributionSchema = z.object({
  source: z.enum(["facebook", "direct", "google", "other"]).optional(),
  utmSource: z.string().trim().max(200).optional(),
  utmMedium: z.string().trim().max(200).optional(),
  utmCampaign: z.string().trim().max(200).optional(),
  utmContent: z.string().trim().max(200).optional(),
  utmTerm: z.string().trim().max(200).optional(),
  fbclid: z.string().trim().max(500).optional(),
});

export const checkoutOrderSchema = z.object({
  items: z.array(cartLineSchema).min(1).max(MAX_CART_LINES),
  customer: z.object({
    name: z.string().trim().min(2, "Enter your full name.").max(120),
    phone: customerPhoneSchema,
    email: customerEmailSchema,
  }),
  address: z.object({
    addressLine: z
      .string()
      .trim()
      .min(5, "Enter your full delivery address.")
      .max(300),
    city: z.string().trim().min(2, "Enter your city.").max(100),
    postcode: optionalPostcode,
  }),
  shippingMethod: z.enum(SHIPPING_METHOD_IDS, "Choose a shipping method."),
  note: optionalText(500),
  turnstileToken: z.string().trim().min(1).max(4096),
  attribution: checkoutAttributionSchema.optional(),
  consent: z
    .object({
      analytics: z.boolean(),
      marketing: z.boolean(),
    })
    .optional(),
});

export type CheckoutOrderInput = z.infer<typeof checkoutOrderSchema>;
