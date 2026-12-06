import { describe, expect, it } from "vitest";
import {
  hasPermission,
  PERMISSIONS,
  ROLE_PERMISSIONS,
} from "@/modules/auth/permissions";

describe("role permissions", () => {
  it("gives Owner every permission", () => {
    for (const permission of PERMISSIONS) {
      expect(hasPermission("OWNER", permission)).toBe(true);
    }
  });

  it("prevents Worker from managing staff, products, or settings", () => {
    expect(hasPermission("WORKER", "staff.manage")).toBe(false);
    expect(hasPermission("WORKER", "products.manage")).toBe(false);
    expect(hasPermission("WORKER", "settings.manage")).toBe(false);
    expect(hasPermission("WORKER", "inventory.restock")).toBe(true);
    expect(hasPermission("WORKER", "orders.fulfil")).toBe(true);
    expect(hasPermission("WORKER", "orders.edit_customer")).toBe(false);
  });

  it("allows Moderator to confirm but not cancel confirmed orders", () => {
    expect(hasPermission("MODERATOR", "orders.confirm")).toBe(true);
    expect(hasPermission("MODERATOR", "orders.cancel_pending")).toBe(true);
    expect(hasPermission("MODERATOR", "orders.cancel_confirmed")).toBe(false);
    expect(hasPermission("MODERATOR", "inventory.adjust")).toBe(false);
    expect(hasPermission("MODERATOR", "reports.view")).toBe(true);
  });

  it("keeps Manager out of staff and settings", () => {
    expect(hasPermission("MANAGER", "staff.manage")).toBe(false);
    expect(hasPermission("MANAGER", "settings.manage")).toBe(false);
    expect(hasPermission("MANAGER", "products.manage")).toBe(true);
    expect(hasPermission("MANAGER", "orders.cancel_confirmed")).toBe(true);
  });

  it("does not contain duplicate permissions", () => {
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    for (const role of Object.keys(ROLE_PERMISSIONS)) {
      expect(ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS].size).toBeGreaterThan(0);
    }
  });
});
