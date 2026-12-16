import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  cacheOptions: [] as Array<Record<string, unknown>>,
}));

vi.mock("next/cache", () => ({
  revalidateTag: mocks.revalidateTag,
  unstable_cache: (
    fn: (...args: unknown[]) => unknown,
    _keyParts?: string[],
    options?: Record<string, unknown>,
  ) => {
    mocks.cacheOptions.push(options ?? {});
    return fn;
  },
}));

import {
  getCachedBanners,
  getCachedBrands,
  getCachedCategories,
  getCachedProductBySlug,
  getCachedProductList,
} from "@/modules/catalog/cached";
import { revalidateCatalogCache } from "@/modules/catalog/cache-invalidation";

describe("catalog cache tags", () => {
  beforeEach(() => {
    mocks.revalidateTag.mockReset();
  });

  it("registers the shared catalog tag on every cached catalogue reader", () => {
    expect(getCachedBanners).toBeTypeOf("function");
    expect(getCachedBrands).toBeTypeOf("function");
    expect(getCachedCategories).toBeTypeOf("function");
    expect(getCachedProductBySlug).toBeTypeOf("function");
    expect(getCachedProductList).toBeTypeOf("function");
    expect(mocks.cacheOptions.length).toBeGreaterThanOrEqual(5);
    for (const options of mocks.cacheOptions) {
      expect(options.tags).toContain("catalog");
    }
  });

  it("revalidates the catalog tag", () => {
    revalidateCatalogCache();
    expect(mocks.revalidateTag).toHaveBeenCalledWith("catalog");
  });

  it("does not throw when called outside a Next.js request", () => {
    mocks.revalidateTag.mockImplementationOnce(() => {
      throw new Error("static generation store missing");
    });
    expect(() => revalidateCatalogCache()).not.toThrow();
  });
});
