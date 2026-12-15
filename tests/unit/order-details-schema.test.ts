import { describe, expect, it } from "vitest";
import { orderDetailsUpdateSchema } from "@/modules/orders/schemas";

const base = {
  version: 3,
  customerName: "Corrected Customer",
  customerPhone: "01711111111",
  customerEmail: "customer@example.com",
  addressLine: "House 12, Road 3",
  city: "Chattogram",
  postcode: "4100",
  reason: "Customer corrected the address",
};

describe("order details update schema", () => {
  it("accepts a complete payload", () => {
    const parsed = orderDetailsUpdateSchema.parse(base);
    expect(parsed.version).toBe(3);
    expect(parsed.customerEmail).toBe("customer@example.com");
    expect(parsed.city).toBe("Chattogram");
    expect(parsed.postcode).toBe("4100");
  });

  it("turns blank optional fields into null", () => {
    const parsed = orderDetailsUpdateSchema.parse({
      ...base,
      customerEmail: "   ",
      postcode: "",
    });
    expect(parsed.customerEmail).toBeNull();
    expect(parsed.postcode).toBeNull();
  });

  it("requires a reason", () => {
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, reason: "" }),
    ).toThrow(/why the details changed/i);
  });

  it("rejects a malformed email, postcode, phone, city and address", () => {
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, customerEmail: "not-an-email" }),
    ).toThrow();
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, postcode: "41" }),
    ).toThrow(/4 digits/i);
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, addressLine: "abc" }),
    ).toThrow(/full address/i);
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, city: "" }),
    ).toThrow(/city/i);
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, customerPhone: "12345" }),
    ).toThrow(/Bangladeshi/i);
  });

  it("rejects removed legacy address fields being required", () => {
    // Old clients sending only division/district/upazila are no longer valid.
    const parsed = orderDetailsUpdateSchema.safeParse({
      version: 1,
      customerName: "Old Client",
      customerPhone: "01711111111",
      addressLine: "House 12, Road 3",
      reason: "Old payload",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects a missing version", () => {
    const withoutVersion = { ...base } as Partial<typeof base>;
    delete withoutVersion.version;
    expect(() => orderDetailsUpdateSchema.parse(withoutVersion)).toThrow();
  });
});
