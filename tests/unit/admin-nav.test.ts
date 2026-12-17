import { describe, expect, it } from "vitest";
import { getAdminNavLinks, isAdminNavActive } from "@/components/admin/admin-nav";

describe("admin navigation", () => {
  it("shows Staff only to the Owner and keeps every other item for allowed roles", () => {
    const owner = getAdminNavLinks("OWNER").map((link) => link.href);
    expect(owner).toContain("/admin/staff");
    expect(owner).toEqual([
      "/admin",
      "/admin/orders",
      "/admin/products",
      "/admin/delivery",
      "/admin/inventory",
      "/admin/categories",
      "/admin/reports",
      "/admin/emails",
      "/admin/settings",
      "/admin/staff",
    ]);
    for (const role of ["MANAGER", "MODERATOR", "WORKER"] as const) {
      const links = getAdminNavLinks(role).map((link) => link.href);
      expect(links).not.toContain("/admin/staff");
      expect(links).not.toContain("/admin/settings");
    }
    expect(getAdminNavLinks("WORKER").map((link) => link.href)).toEqual([
      "/admin",
      "/admin/orders",
      "/admin/products",
      "/admin/delivery",
      "/admin/inventory",
    ]);
  });

  it("marks exact and nested paths active without treating /admin as global", () => {
    expect(isAdminNavActive("/admin", "/admin")).toBe(true);
    expect(isAdminNavActive("/admin/orders", "/admin")).toBe(false);
    expect(isAdminNavActive("/admin/products/new", "/admin/products")).toBe(true);
    expect(isAdminNavActive("/admin/products", "/admin/products")).toBe(true);
    expect(isAdminNavActive("/admin/staff", "/admin/staff")).toBe(true);
  });
});
