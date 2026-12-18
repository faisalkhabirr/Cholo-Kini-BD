import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { handleApiError, problem } from "@/lib/api-problem";
import { getProductAvailability } from "@/modules/catalog/public";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const limited = enforceRateLimit(request, {
      key: "product-availability",
      limit: 240,
      windowMs: 60_000,
      instance: "/api/v1/products/:slug/availability",
    });
    if (limited) return limited;

    const { slug } = await context.params;
    const availability = await getProductAvailability(slug);
    if (!availability) {
      return problem(404, "NOT_FOUND", "Product not found", "This product is not available.", `/api/v1/products/${slug}/availability`);
    }
    return NextResponse.json(
      { data: availability },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/products/:slug/availability");
  }
}
