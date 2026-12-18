"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CartButton } from "@/components/cart/cart-button";
import { HeaderMoreMenu } from "./header-more-menu";
import {
  HelpIcon,
  SearchIcon,
  ShopIcon,
  TrackIcon,
} from "@/components/ui/icons";

type HeaderCategory = {
  id: string;
  name: string;
  slug: string;
};

export function HeaderClient({
  categories,
}: {
  categories: ReadonlyArray<HeaderCategory>;
}) {
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!searchOpen) return;
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [searchOpen]);

  useEffect(() => {
    setSearchOpen(false);
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40">
      <div className="bg-brand">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:h-20 sm:gap-6 sm:px-6">
          <Link
            href="/"
            aria-label="ThreeCart home"
            className="shrink-0 transition-opacity hover:opacity-85"
          >
            <Image
              src="/brand/threecart-logo.png"
              alt="ThreeCart"
              width={393}
              height={113}
              priority
              className="h-10 w-auto sm:h-12"
            />
          </Link>

          <div className="hidden flex-1 justify-center sm:flex">
            <SearchForm className="w-full max-w-xl" />
          </div>

          <div className="ml-auto flex items-center gap-0 sm:gap-5">
            <button
              type="button"
              onClick={() => setSearchOpen((value) => !value)}
              aria-label="Search"
              aria-expanded={searchOpen}
              aria-controls="mobile-search"
              className="flex h-10 w-8 items-center justify-center text-ink/75 transition-colors hover:text-ink sm:hidden"
            >
              <SearchIcon className="h-[22px] w-[22px]" />
            </button>
            <NavAction href="/track" label="Track Order">
              <TrackIcon className="h-[22px] w-[22px]" />
            </NavAction>
            <NavAction href="/faq" label="FAQs">
              <HelpIcon className="h-[22px] w-[22px]" />
            </NavAction>
            <NavAction href="/shop" label="Shop">
              <ShopIcon className="h-[22px] w-[22px]" />
            </NavAction>
            <CartButton />
            <HeaderMoreMenu />
          </div>
        </div>

        {searchOpen ? (
          <div id="mobile-search" className="px-4 pb-3 sm:hidden">
            <SearchForm inputRef={searchRef} />
          </div>
        ) : null}
      </div>

      <div className="bg-ink text-surface">
        <nav
          aria-label="Categories"
          className="mx-auto flex max-w-6xl items-center gap-6 overflow-x-auto px-4 py-3 text-[13px] sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Link
            href="/shop"
            className="whitespace-nowrap transition-colors hover:text-brand"
          >
            All Products
          </Link>
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/category/${category.slug}`}
              className="whitespace-nowrap transition-colors hover:text-brand"
            >
              {category.name}
            </Link>
          ))}
          <Link
            href="/shop?sort=newest"
            className="whitespace-nowrap transition-colors hover:text-brand"
          >
            New Arrivals
          </Link>
          <Link
            href="/shop?sort=featured"
            className="whitespace-nowrap transition-colors hover:text-brand"
          >
            Featured
          </Link>
        </nav>
      </div>
    </header>
  );
}

function SearchForm({
  className = "",
  inputRef,
}: {
  className?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  return (
    <form action="/search" role="search" className={className}>
      <div className="relative">
        <input
          ref={inputRef}
          name="q"
          type="search"
          aria-label="Search products"
          placeholder="Search products…"
          className="h-11 w-full rounded-lg border border-line/60 bg-surface px-4 pr-11 text-base text-ink outline-none placeholder:text-ink/60 focus:border-accent sm:text-sm"
        />
        <button
          type="submit"
          aria-label="Search"
          className="absolute right-1 top-0 flex h-11 w-10 items-center justify-center text-ink/60 transition-colors hover:text-ink"
        >
          <SearchIcon className="h-5 w-5" />
        </button>
      </div>
    </form>
  );
}

function NavAction({
  href,
  label,
  children,
}: {
  href: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="flex h-10 w-8 flex-col items-center justify-center gap-1 text-ink/75 transition-colors hover:text-ink sm:h-auto sm:w-auto"
    >
      {children}
      <span className="hidden text-[10px] font-medium leading-none sm:block">
        {label}
      </span>
    </Link>
  );
}
