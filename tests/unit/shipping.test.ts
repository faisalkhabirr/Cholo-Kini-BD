import { describe, expect, it } from "vitest";
import {
  SHIPPING_METHODS,
  hasCityShippingMismatch,
  inferShippingMethodFromCity,
  shippingFeeMinor,
  shippingMethodLabel,
} from "@/lib/shipping";
import { displayVariantTitle } from "@/lib/variant-title";

describe("shipping config", () => {
  it("defines exactly two methods with the agreed fees", () => {
    expect(SHIPPING_METHODS).toEqual([
      { id: "inside_ctg", label: "Inside CTG", feeMinor: 8000 },
      { id: "outside_ctg", label: "Outside CTG", feeMinor: 13000 },
    ]);
    expect(shippingFeeMinor("inside_ctg")).toBe(8000);
    expect(shippingFeeMinor("outside_ctg")).toBe(13000);
    expect(shippingMethodLabel("inside_ctg")).toBe("Inside CTG");
    expect(shippingMethodLabel("legacy")).toBeNull();
    expect(shippingMethodLabel(null)).toBeNull();
  });

  it.each([
    "Chattogram",
    "chittagong",
    "CTG",
    "ctg sadar",
    "  Chattogram  ",
    "চট্টগ্রাম",
  ])("infers inside_ctg from city %s", (city) => {
    expect(inferShippingMethodFromCity(city)).toBe("inside_ctg");
  });

  it.each(["Dhaka", "Sylhet", "Cox's Bazar", ""])(
    "infers outside_ctg from city %s",
    (city) => {
      expect(inferShippingMethodFromCity(city)).toBe("outside_ctg");
    },
  );

  it("flags mismatches between the free-text city and the chosen method", () => {
    expect(hasCityShippingMismatch("Chattogram", "outside_ctg")).toBe(true);
    expect(hasCityShippingMismatch("Dhaka", "inside_ctg")).toBe(true);
    expect(hasCityShippingMismatch("Chattogram", "inside_ctg")).toBe(false);
    expect(hasCityShippingMismatch("Dhaka", "outside_ctg")).toBe(false);
    expect(hasCityShippingMismatch("", "inside_ctg")).toBe(false);
  });
});

describe("displayVariantTitle", () => {
  it("hides the Default placeholder in every casing", () => {
    expect(displayVariantTitle("Default")).toBeNull();
    expect(displayVariantTitle("default")).toBeNull();
    expect(displayVariantTitle("  DEFAULT ")).toBeNull();
    expect(displayVariantTitle("")).toBeNull();
    expect(displayVariantTitle(null)).toBeNull();
  });

  it("keeps real option names", () => {
    expect(displayVariantTitle("Black / Large")).toBe("Black / Large");
  });
});
