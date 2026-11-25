import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { getPublicProductBySlug } from "@/modules/catalog/public";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const product = await getPublicProductBySlug(slug);
    if (!product) {
      return problem(404, "NOT_FOUND", "Product not found", "This product is not available.", `/api/v1/products/${slug}`);
    }
    return NextResponse.json(
      { data: product },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/products/:slug");
  }
}
