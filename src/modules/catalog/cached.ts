import { unstable_cache } from "next/cache";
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
  { revalidate: 60 },
);

export const getCachedCategories = unstable_cache(
  listPublicCategories,
  ["catalog-categories-v1"],
  { revalidate: 300 },
);

export const getCachedBrands = unstable_cache(
  listBrands,
  ["catalog-brands-v1"],
  { revalidate: 300 },
);

export const getCachedProductBySlug = unstable_cache(
  getPublicProductBySlug,
  ["catalog-product-v1"],
  { revalidate: 60 },
);

const cachedProductList = unstable_cache(
  async (query: PublicProductQuery) => listPublicProducts(query),
  ["catalog-list-v1"],
  { revalidate: 30 },
);

export function getCachedProductList(query: PublicProductQuery) {
  return cachedProductList(query);
}
