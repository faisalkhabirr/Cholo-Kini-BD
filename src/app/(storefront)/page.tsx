import Link from "next/link";
import { CategoryCarousel } from "@/components/storefront/category-carousel";
import { HeroCarousel } from "@/components/storefront/hero-carousel";
import { ProductGrid } from "@/components/storefront/product-grid";
import { StoreJsonLd } from "@/components/storefront/store-jsonld";
import { getCspNonce } from "@/lib/csp-nonce";
import {
  getCachedBanners,
  getCachedCategories,
  getCachedProductList,
} from "@/modules/catalog/cached";
import { publicProductQuerySchema } from "@/modules/catalog/schemas";

export const revalidate = 60;

export default async function HomePage() {
  const nonce = await getCspNonce();
  const base = publicProductQuerySchema.parse({ sort: "newest", pageSize: 12 });
  const [banners, categories, featured, newest] = await Promise.all([
    getCachedBanners(),
    getCachedCategories(),
    getCachedProductList({ ...base, sort: "featured", pageSize: 4 }),
    getCachedProductList({ ...base, sort: "newest", pageSize: 3 }),
  ]);

  return (
    <main>
      <StoreJsonLd nonce={nonce} />
      <HeroCarousel banners={banners} />

      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
              Browse
            </p>
            <h2 className="mt-2 font-display text-3xl">Shop by category</h2>
          </div>
          <Link href="/shop" className="text-sm underline">
            View all
          </Link>
        </div>

        <CategoryCarousel categories={categories} />
      </div>

      {featured.items.length > 0 ? (
        <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
                Selected
              </p>
              <h2 className="mt-2 font-display text-3xl">Featured picks</h2>
            </div>
            <Link href="/shop?sort=featured" className="text-sm underline">
              See featured picks
            </Link>
          </div>
          <div className="mt-6">
            <ProductGrid products={featured.items} />
          </div>
        </section>
      ) : null}

      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
              Just in
            </p>
            <h2 className="mt-2 font-display text-3xl">New arrivals</h2>
          </div>
          <Link href="/shop" className="text-sm underline">
            Shop all
          </Link>
        </div>
        <div className="mt-6">
          <ProductGrid products={newest.items} />
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-6 px-6 py-10 text-sm sm:grid-cols-3">
          <p><strong>Cash on Delivery.</strong> Pay when the parcel arrives.</p>
          <p><strong>Phone-confirmed.</strong> We call before dispatch.</p>
          <p><strong>Guest checkout.</strong> No account needed.</p>
        </div>
      </section>
    </main>
  );
}
