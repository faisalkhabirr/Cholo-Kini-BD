import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { getProductAvailability } from "@/modules/catalog/public";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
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
