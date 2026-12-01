"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Category = {
  id: string;
  name: string;
  slug: string;
};

export function CategoryCarousel({ categories }: { categories: Category[] }) {
  const scrollerRef = useRef<HTMLUListElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const update = () => {
      setCanPrev(scroller.scrollLeft > 4);
      setCanNext(
        scroller.scrollLeft + scroller.clientWidth <
          scroller.scrollWidth - 4,
      );
    };

    update();
    scroller.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(scroller);

    return () => {
      scroller.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);

  if (categories.length === 0) return null;

  const scrollable = canPrev || canNext;

  function scrollByPage(direction: -1 | 1) {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const amount = Math.max(180, Math.round(scroller.clientWidth * 0.8));
    scroller.scrollBy({ left: direction * amount, behavior: "smooth" });
  }

  return (
    <div className="mt-6 flex items-center gap-2 rounded-2xl bg-surface p-2 sm:gap-3 sm:p-3">
      {scrollable ? (
        <button
          type="button"
          onClick={() => scrollByPage(-1)}
          disabled={!canPrev}
          aria-label="Scroll categories left"
          aria-controls="category-carousel"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-surface shadow-md transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
      ) : null}

      <nav
        aria-label="Shop by category"
        className="min-w-0 flex-1"
      >
        <ul
          ref={scrollerRef}
          id="category-carousel"
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-1 pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-4"
        >
          {categories.slice(0, 8).map((category) => (
            <li
              key={category.id}
              className="w-32 shrink-0 snap-start sm:w-auto sm:flex-1"
            >
              <Link
                href={`/category/${category.slug}`}
                className="group flex h-full flex-col items-center"
              >
                <span className="flex aspect-[3/2] w-full items-center justify-center rounded-xl border border-ink/10 bg-page p-2 shadow-sm transition-colors group-hover:border-accent/40 sm:p-3">
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand/20 text-accent transition-colors group-hover:bg-brand/30 sm:h-16 sm:w-16 md:h-20 md:w-20">
                    <CategoryArt slug={category.slug} />
                  </span>
                </span>
                <span className="mt-2.5 text-center text-sm font-medium text-ink/80 transition-colors group-hover:text-accent sm:mt-3 sm:text-base">
                  {category.name}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {scrollable ? (
        <button
          type="button"
          onClick={() => scrollByPage(1)}
          disabled={!canNext}
          aria-label="Scroll categories right"
          aria-controls="category-carousel"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-surface shadow-md transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronRightIcon className="h-5 w-5" />
        </button>
      ) : null}
    </div>
  );
}

function CategoryArt({ slug }: { slug: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-8 w-8 sm:h-9 sm:w-9 md:h-11 md:w-11"
    >
      {slug === "baby-care" ? (
        <>
          <path d="M27 16h10" />
          <path d="M29 16v6h6v-6" />
          <path d="M25 22h14l-1 26a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z" />
          <path d="M27 32h10M27 40h10" />
        </>
      ) : slug === "grooming" ? (
        <>
          <rect x="23" y="12" width="18" height="10" rx="3" />
          <path d="M25 17h14" />
          <path d="M27 22h10v28H27z" />
          <path d="M30 28h4M30 35h4M30 42h4" />
        </>
      ) : slug === "kitchen" ? (
        <>
          <path d="M19 27h24v19a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4z" />
          <path d="M19 33h-4M43 34c7 0 7 9 0 9" />
          <path d="M27 27v-7h10v7" />
          <path d="M29 16h6" />
          <path d="M25 40h12" />
        </>
      ) : slug === "home-care" ? (
        <>
          <path d="M27 22h12v27H27z" />
          <path d="M31 22v-6h4v6" />
          <path d="M35 16h6v3" />
          <path d="M41 18l4-5" />
          <path d="M31 30h4M31 37h4M31 44h4" />
        </>
      ) : (
        <>
          <path d="M21 24h22l-2 23H23z" />
          <path d="M27 24v-4a5 5 0 0 1 10 0v4" />
        </>
      )}
    </svg>
  );
}

function ChevronLeftIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function ChevronRightIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
