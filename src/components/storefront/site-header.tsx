import Link from "next/link";
import { CartButton } from "@/components/cart/cart-button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-4 sm:px-6">
        <Link href="/" className="font-display text-2xl tracking-tight">
          Cholo Kini
        </Link>
        <nav className="order-3 flex w-full items-center gap-5 text-sm text-ink/70 sm:order-none sm:w-auto">
          <Link href="/shop" className="hover:text-ink">
            Shop
          </Link>
          <Link href="/search" className="hover:text-ink">
            Search
          </Link>
        </nav>
        <form action="/search" className="ml-auto flex min-w-0 flex-1 justify-end sm:max-w-xs">
          <label htmlFor="site-search" className="sr-only">
            Search products
          </label>
          <input
            id="site-search"
            name="q"
            type="search"
            placeholder="Search accessories…"
            className="h-10 w-full rounded-full border border-line bg-surface px-4 text-base outline-none focus:border-accent sm:text-sm"
          />
        </form>
        <CartButton />
      </div>
    </header>
  );
}
