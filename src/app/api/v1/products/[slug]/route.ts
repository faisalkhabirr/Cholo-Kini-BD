import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { handleApiError, problem } from "@/lib/api-problem";
import { getPublicProductBySlug } from "@/modules/catalog/public";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const limited = enforceRateLimit(request, {
      key: "product-detail",
      limit: 120,
      windowMs: 60_000,
      instance: "/api/v1/products/:slug",
    });
    if (limited) return limited;

    const { slug } = await context.params;
    const product = await getPublicProductBySlug(slug);
    if (!product) {
      return problem(404, "NOT_FOUND", "Product not found", "This product is not available.", `/api/v1/products/${slug}`);
    }
    return NextResponse.json(
      { data: product },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/products/:slug");
  }
}
