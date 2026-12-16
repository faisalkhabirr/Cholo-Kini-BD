import { revalidateTag } from "next/cache";

export const CATALOG_CACHE_TAG = "catalog";

/**
 * Invalidates all cached public catalogue reads (products, lists, categories,
 * brands and banners). Safe to call from scripts/tests outside a Next request;
 * there is simply no Next cache to invalidate in that case.
 */
export function revalidateCatalogCache(): void {
  try {
    revalidateTag(CATALOG_CACHE_TAG);
  } catch {
    // Next.js throws when called outside a request/static generation store.
  }
}
