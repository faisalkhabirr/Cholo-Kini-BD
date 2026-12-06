import { describe, expect, it } from "vitest";
import { orderDetailsUpdateSchema } from "@/modules/orders/schemas";

const base = {
  version: 3,
  customerName: "Corrected Customer",
  customerPhone: "01711111111",
  customerEmail: "customer@example.com",
  divisionId: "0b8f3a7e-2f43-4f5f-9f5e-0d6f1c9a8b71",
  districtId: "2d5f5a41-6c31-4d0e-9f1e-3a7c5b9d2e64",
  upazilaId: "9c1e7b52-8a4d-4c6f-a1b2-7e3d5f8c0a29",
  area: "Agrabad",
  addressLine: "House 12, Road 3",
  landmark: "Near Wellpark",
  postcode: "4100",
  reason: "Customer corrected the address",
};

describe("order details update schema", () => {
  it("accepts a complete payload", () => {
    const parsed = orderDetailsUpdateSchema.parse(base);
    expect(parsed.version).toBe(3);
    expect(parsed.customerEmail).toBe("customer@example.com");
    expect(parsed.postcode).toBe("4100");
  });

  it("turns blank optional fields into null", () => {
    const parsed = orderDetailsUpdateSchema.parse({
      ...base,
      customerEmail: "   ",
      area: "",
      landmark: "",
      postcode: "",
    });
    expect(parsed.customerEmail).toBeNull();
    expect(parsed.area).toBeNull();
    expect(parsed.landmark).toBeNull();
    expect(parsed.postcode).toBeNull();
  });

  it("requires a reason", () => {
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, reason: "" }),
    ).toThrow(/why the details changed/i);
  });

  it("rejects a malformed email, postcode, and address", () => {
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, customerEmail: "not-an-email" }),
    ).toThrow();
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, postcode: "41" }),
    ).toThrow(/4 digits/i);
    expect(() =>
      orderDetailsUpdateSchema.parse({ ...base, addressLine: "abc" }),
    ).toThrow(/full address/i);
  });

  it("rejects a missing version", () => {
    const withoutVersion = { ...base } as Partial<typeof base>;
    delete withoutVersion.version;
    expect(() => orderDetailsUpdateSchema.parse(withoutVersion)).toThrow();
  });
});
