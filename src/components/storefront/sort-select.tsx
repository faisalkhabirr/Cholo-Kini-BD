"use client";

import { usePathname, useRouter } from "next/navigation";

export function SortSelect({
  value,
  searchParams,
}: {
  value: string;
  searchParams: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const pathname = usePathname();

  function onChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const params = new URLSearchParams();
    for (const [key, entry] of Object.entries(searchParams)) {
      if (key !== "sort" && key !== "page" && entry) {
        params.set(key, entry);
      }
    }
    params.set("sort", event.target.value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <label className="flex items-center gap-2 text-sm text-ink/60">
      <span className="hidden sm:inline">Sort</span>
      <select
        value={value}
        onChange={onChange}
        aria-label="Sort products"
        className="h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink"
      >
        <option value="newest">Newest</option>
        <option value="featured">Featured</option>
        <option value="price_asc">Price: low to high</option>
        <option value="price_desc">Price: high to low</option>
      </select>
    </label>
  );
}
