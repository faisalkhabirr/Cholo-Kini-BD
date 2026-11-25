import { describe, expect, it } from "vitest";
import {
  MAX_QTY_PER_ITEM,
  checkoutFormSchema,
  checkoutOrderSchema,
  quoteRequestSchema,
} from "@/modules/checkout/schemas";

const divisionId = "11111111-1111-4111-8111-111111111111";
const districtId = "22222222-2222-4222-8222-222222222222";
const upazilaId = "33333333-3333-4333-8333-333333333333";

const valid = {
  name: "Rahim Uddin",
  phone: "01812 345678",
  email: "",
  divisionId,
  districtId,
  upazilaId,
  area: "Agrabad",
  addressLine: "House 12, Road 3, Block B",
  landmark: "Near Wellpark",
  postcode: "4100",
  note: "Call before delivery",
};

describe("checkoutFormSchema", () => {
  it("accepts a complete Bangladeshi address", () => {
    expect(checkoutFormSchema.safeParse(valid).success).toBe(true);
  });

  it("normalizes an empty optional email", () => {
    const result = checkoutFormSchema.parse({ ...valid, email: "" });
    expect(result.email).toBe("");
  });

  it("rejects an invalid phone number", () => {
    const result = checkoutFormSchema.safeParse({ ...valid, phone: "0171234567" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain("Bangladeshi");
    }
  });

  it("rejects an invalid email when one is provided", () => {
    expect(checkoutFormSchema.safeParse({ ...valid, email: "not-an-email" }).success).toBe(false);
  });

  it("requires division, district, and upazila", () => {
    const result = checkoutFormSchema.safeParse({
      ...valid,
      divisionId: "",
      districtId: "",
      upazilaId: "",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toEqual(expect.arrayContaining(["divisionId", "districtId", "upazilaId"]));
    }
  });

  it("requires a street address and a valid 4-digit postcode", () => {
    const result = checkoutFormSchema.safeParse({
      ...valid,
      addressLine: "",
      postcode: "41",
    });
    expect(result.success).toBe(false);
  });
});

describe("checkoutOrderSchema", () => {
  const order = {
    items: [
      {
        variantId: "44444444-4444-4444-8444-444444444444",
        qty: 2,
      },
    ],
    customer: {
      name: "Rahim Uddin",
      phone: "01812 345678",
      email: "rahim@example.com",
    },
    address: {
      divisionId,
      districtId,
      upazilaId,
      area: "Agrabad",
      addressLine: "House 12, Road 3, Block B",
      landmark: "Near Wellpark",
      postcode: "4100",
    },
    note: "Call before delivery",
    turnstileToken: "test-token",
    attribution: { utmSource: "facebook", fbclid: "abc123" },
  };

  it("accepts a complete order payload", () => {
    expect(checkoutOrderSchema.safeParse(order).success).toBe(true);
  });

  it("requires a Turnstile token", () => {
    expect(
      checkoutOrderSchema.safeParse({ ...order, turnstileToken: "" }).success,
    ).toBe(false);
  });

  it("rejects an invalid phone and empty cart", () => {
    expect(
      checkoutOrderSchema.safeParse({
        ...order,
        customer: { ...order.customer, phone: "0171234567" },
      }).success,
    ).toBe(false);
    expect(checkoutOrderSchema.safeParse({ ...order, items: [] }).success).toBe(false);
  });

  it("rejects an unknown attribution source", () => {
    expect(
      checkoutOrderSchema.safeParse({
        ...order,
        attribution: { source: "tiktok" },
      }).success,
    ).toBe(false);
  });
});

describe("quoteRequestSchema", () => {
  it("accepts a cart without a district and caps quantity", () => {
    const variantId = "44444444-4444-4444-8444-444444444444";
    expect(
      quoteRequestSchema.safeParse({
        items: [{ variantId, qty: MAX_QTY_PER_ITEM }],
      }).success,
    ).toBe(true);
    expect(
      quoteRequestSchema.safeParse({
        items: [{ variantId, qty: MAX_QTY_PER_ITEM + 1 }],
      }).success,
    ).toBe(false);
  });

  it("rejects an empty cart", () => {
    expect(quoteRequestSchema.safeParse({ items: [] }).success).toBe(false);
  });
});
