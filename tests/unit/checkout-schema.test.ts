import { describe, expect, it } from "vitest";
import {
  checkoutFormSchema,
  checkoutOrderSchema,
  quoteRequestSchema,
} from "@/modules/checkout/schemas";

const validForm = {
  name: "Rahim Uddin",
  email: "  Rahim@Example.COM ",
  addressLine: "House 12, Road 3, Block B",
  city: "Chattogram",
  postcode: "4100",
  phone: "01812 345678",
  shippingMethod: "inside_ctg",
  note: "Call before delivery",
};

describe("checkoutFormSchema", () => {
  it("accepts a complete address and normalizes the email", () => {
    const result = checkoutFormSchema.safeParse(validForm);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("rahim@example.com");
    }
  });

  it("requires an email and rejects invalid emails", () => {
    expect(checkoutFormSchema.safeParse({ ...validForm, email: "" }).success).toBe(false);
    expect(checkoutFormSchema.safeParse({ ...validForm, email: "   " }).success).toBe(false);
    expect(
      checkoutFormSchema.safeParse({ ...validForm, email: "not-an-email" }).success,
    ).toBe(false);
    expect(
      checkoutFormSchema.safeParse({ ...validForm, email: undefined }).success,
    ).toBe(false);
  });

  it("rejects an invalid phone number", () => {
    const result = checkoutFormSchema.safeParse({ ...validForm, phone: "0171234567" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain("Bangladeshi");
    }
  });

  it("requires address, city and a shipping method", () => {
    const result = checkoutFormSchema.safeParse({
      ...validForm,
      addressLine: "",
      city: "",
      shippingMethod: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toEqual(
        expect.arrayContaining(["addressLine", "city", "shippingMethod"]),
      );
    }
  });

  it("treats postal code as optional but validates the 4-digit rule when present", () => {
    expect(
      checkoutFormSchema.safeParse({ ...validForm, postcode: "" }).success,
    ).toBe(true);
    expect(
      checkoutFormSchema.safeParse({ ...validForm, postcode: undefined }).success,
    ).toBe(true);
    expect(
      checkoutFormSchema.safeParse({ ...validForm, postcode: "41" }).success,
    ).toBe(false);
    expect(
      checkoutFormSchema.safeParse({ ...validForm, postcode: "41AB" }).success,
    ).toBe(false);
  });

  it("rejects unknown shipping methods", () => {
    expect(
      checkoutFormSchema.safeParse({ ...validForm, shippingMethod: "free" }).success,
    ).toBe(false);
  });
});

const validOrder = {
  items: [{ variantId: "44444444-4444-4444-8444-444444444444", qty: 2 }],
  customer: {
    name: "Rahim Uddin",
    phone: "01812 345678",
    email: "  Rahim@Example.com ",
  },
  address: {
    addressLine: "House 12, Road 3, Block B",
    city: "Chattogram",
    postcode: "4100",
  },
  shippingMethod: "outside_ctg",
  note: "Call before delivery",
  turnstileToken: "test-token",
  attribution: { utmSource: "facebook", fbclid: "abc123" },
};

describe("checkoutOrderSchema", () => {
  it("accepts a complete order payload and lowercases the email", () => {
    const result = checkoutOrderSchema.safeParse(validOrder);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.customer.email).toBe("rahim@example.com");
    }
  });

  it("requires a valid email on the backend contract", () => {
    expect(
      checkoutOrderSchema.safeParse({
        ...validOrder,
        customer: { ...validOrder.customer, email: "" },
      }).success,
    ).toBe(false);
    expect(
      checkoutOrderSchema.safeParse({
        ...validOrder,
        customer: { ...validOrder.customer, email: "bad" },
      }).success,
    ).toBe(false);
  });

  it("requires a Turnstile token, a shipping method and non-empty items", () => {
    expect(
      checkoutOrderSchema.safeParse({ ...validOrder, turnstileToken: "" }).success,
    ).toBe(false);
    expect(
      checkoutOrderSchema.safeParse({ ...validOrder, shippingMethod: "" }).success,
    ).toBe(false);
    expect(checkoutOrderSchema.safeParse({ ...validOrder, items: [] }).success).toBe(
      false,
    );
  });

  it("rejects an invalid phone", () => {
    expect(
      checkoutOrderSchema.safeParse({
        ...validOrder,
        customer: { ...validOrder.customer, phone: "0171234567" },
      }).success,
    ).toBe(false);
  });

  it("strips client-supplied fees and totals", () => {
    const parsed = checkoutOrderSchema.parse({
      ...validOrder,
      deliveryFeeMinor: 1,
      totalMinor: 1,
      subtotalMinor: 1,
    });
    expect(parsed).not.toHaveProperty("deliveryFeeMinor");
    expect(parsed).not.toHaveProperty("totalMinor");
    expect(parsed).not.toHaveProperty("subtotalMinor");
  });

  it("rejects an unknown attribution source", () => {
    expect(
      checkoutOrderSchema.safeParse({
        ...validOrder,
        attribution: { source: "tiktok" },
      }).success,
    ).toBe(false);
  });
});

describe("quoteRequestSchema", () => {
  it("allows a missing shipping method and strips client prices", () => {
    const parsed = quoteRequestSchema.parse({
      items: validOrder.items,
      deliveryFeeMinor: 1,
      totalMinor: 1,
    });
    expect(parsed.shippingMethod).toBeUndefined();
    expect(parsed).not.toHaveProperty("deliveryFeeMinor");
  });
});
