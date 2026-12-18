import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

function hrefFor(
  basePath: string,
  searchParams: Record<string, string | undefined>,
  page: number,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (key !== "page" && value) {
      params.set(key, value);
    }
  }
  if (page > 1) {
    params.set("page", String(page));
  }
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function Pagination({
  basePath,
  searchParams,
  page,
  pageCount,
}: {
  basePath: string;
  searchParams: Record<string, string | undefined>;
  page: number;
  pageCount: number;
}) {
  if (pageCount <= 1) {
    return null;
  }

  const pages = Array.from({ length: pageCount }, (_, index) => index + 1).filter(
    (value) =>
      value === 1 ||
      value === pageCount ||
      Math.abs(value - page) <= 1,
  );

  return (
    <nav aria-label="Pagination" className="mt-12 flex flex-wrap items-center justify-center gap-2">
      {page > 1 ? (
        <Link
          href={hrefFor(basePath, searchParams, page - 1)}
          className="inline-flex h-10 items-center gap-1 rounded-lg border border-line px-3 text-sm"
        >
          <ChevronLeftIcon className="h-4 w-4" />
          Previous
        </Link>
      ) : null}

      {pages.map((value, index) => {
        const previous = pages[index - 1];
        return (
          <span key={value} className="flex items-center gap-2">
            {previous && value - previous > 1 ? (
              <span className="text-ink/60">…</span>
            ) : null}
            <Link
              href={hrefFor(basePath, searchParams, value)}
              aria-current={value === page ? "page" : undefined}
              className={`flex h-10 w-10 items-center justify-center rounded-lg text-sm ${
                value === page
                  ? "bg-ink text-paper"
                  : "border border-line bg-surface"
              }`}
            >
              {value}
            </Link>
          </span>
        );
      })}

      {page < pageCount ? (
        <Link
          href={hrefFor(basePath, searchParams, page + 1)}
          className="inline-flex h-10 items-center gap-1 rounded-lg border border-line px-3 text-sm"
        >
          Next
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      ) : null}
    </nav>
  );
}
