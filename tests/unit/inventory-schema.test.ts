import { describe, expect, it } from "vitest";
import {
  inventoryListQuerySchema,
  stockAdjustmentSchema,
} from "@/modules/inventory/schemas";

describe("stockAdjustmentSchema", () => {
  it("accepts positive restock and negative correction", () => {
    expect(
      stockAdjustmentSchema.safeParse({
        delta: 5,
        type: "restock",
        reason: "Supplier delivery",
      }).success,
    ).toBe(true);
    expect(
      stockAdjustmentSchema.safeParse({
        delta: -2,
        type: "adjustment",
        reason: "Cycle count correction",
      }).success,
    ).toBe(true);
    expect(
      stockAdjustmentSchema.safeParse({
        delta: -1,
        type: "damage",
        reason: "Damaged in warehouse",
      }).success,
    ).toBe(true);
  });

  it("rejects zero, sign/type mismatches, and short reasons", () => {
    expect(
      stockAdjustmentSchema.safeParse({
        delta: 0,
        type: "restock",
        reason: "Nothing",
      }).success,
    ).toBe(false);
    expect(
      stockAdjustmentSchema.safeParse({
        delta: 3,
        type: "adjustment",
        reason: "Wrong sign",
      }).success,
    ).toBe(false);
    expect(
      stockAdjustmentSchema.safeParse({
        delta: -3,
        type: "restock",
        reason: "Wrong sign",
      }).success,
    ).toBe(false);
    expect(
      stockAdjustmentSchema.safeParse({
        delta: 1,
        type: "restock",
        reason: "x",
      }).success,
    ).toBe(false);
  });
});

describe("inventoryListQuerySchema", () => {
  it("defaults pagination and accepts low-stock filters", () => {
    expect(inventoryListQuerySchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 50,
    });
    expect(inventoryListQuerySchema.parse({ lowStock: "true" }).lowStock).toBe(
      "true",
    );
    expect(inventoryListQuerySchema.safeParse({ lowStock: "yes" }).success).toBe(
      false,
    );
  });
});
