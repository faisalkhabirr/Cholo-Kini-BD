import Link from "next/link";
import { HeroCarousel } from "@/components/storefront/hero-carousel";
import { ProductGrid } from "@/components/storefront/product-grid";
import { StoreJsonLd } from "@/components/storefront/store-jsonld";
import { getCspNonce } from "@/lib/csp-nonce";
import {
  getCachedBanners,
  getCachedCategories,
} from "@/modules/catalog/cached";
import { listPublicProducts } from "@/modules/catalog/public";
import { publicProductQuerySchema } from "@/modules/catalog/schemas";

export const revalidate = 60;

export default async function HomePage() {
  const nonce = await getCspNonce();
  const base = publicProductQuerySchema.parse({ sort: "newest", pageSize: 12 });
  const [banners, categories, featured, newest] = await Promise.all([
    getCachedBanners(),
    getCachedCategories(),
    listPublicProducts({ ...base, sort: "featured", pageSize: 8 }),
    listPublicProducts({ ...base, sort: "newest", pageSize: 8 }),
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

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {categories.slice(0, 8).map((category, index) => (
            <Link
              key={category.id}
              href={`/category/${category.slug}`}
              className={`flex min-h-28 flex-col justify-between rounded-xl border border-line p-4 transition-colors hover:border-accent ${
                index % 3 === 0 ? "bg-sand/60" : "bg-surface"
              }`}
            >
              <span className="font-display text-2xl text-ink/25">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="text-sm font-medium">{category.name}</span>
            </Link>
          ))}
        </div>
      </div>

      {featured.items.length > 0 ? (
        <section className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-accent">
                Selected
              </p>
              <h2 className="mt-2 font-display text-3xl">Featured pieces</h2>
            </div>
            <Link href="/shop?sort=featured" className="text-sm underline">
              See more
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
          <p><strong>Replacement policy.</strong> Damaged or defective items are covered.</p>
        </div>
      </section>
    </main>
  );
}
