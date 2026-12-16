import { unstable_cache } from "next/cache";
import { CATALOG_CACHE_TAG } from "./cache-invalidation";
import {
  getPublicProductBySlug,
  listActiveBanners,
  listBrands,
  listPublicCategories,
  listPublicProducts,
  type PublicProductQuery,
} from "./public";

export const getCachedBanners = unstable_cache(
  listActiveBanners,
  ["catalog-banners-v1"],
  { revalidate: 60, tags: [CATALOG_CACHE_TAG] },
);

export const getCachedCategories = unstable_cache(
  listPublicCategories,
  ["catalog-categories-v1"],
  { revalidate: 300, tags: [CATALOG_CACHE_TAG] },
);

export const getCachedBrands = unstable_cache(
  listBrands,
  ["catalog-brands-v1"],
  { revalidate: 300, tags: [CATALOG_CACHE_TAG] },
);

export const getCachedProductBySlug = unstable_cache(
  getPublicProductBySlug,
  ["catalog-product-v1"],
  { revalidate: 60, tags: [CATALOG_CACHE_TAG] },
);

const cachedProductList = unstable_cache(
  async (query: PublicProductQuery) => listPublicProducts(query),
  ["catalog-list-v1"],
  { revalidate: 30, tags: [CATALOG_CACHE_TAG] },
);

export function getCachedProductList(query: PublicProductQuery) {
  return cachedProductList(query);
}
