import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { getCachedProductList } from "@/modules/catalog/cached";
import { publicProductQuerySchema } from "@/modules/catalog/schemas";

export async function GET(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "products-list",
      limit: 120,
      windowMs: 60_000,
      instance: "/api/v1/products",
    });
    if (limited) return limited;

    const query = publicProductQuerySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries()),
    );
    const result = await getCachedProductList(query);
    return NextResponse.json(
      { data: result.items, meta: { total: result.total, page: result.page, pageSize: result.pageSize, pageCount: result.pageCount } },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/products");
  }
}
