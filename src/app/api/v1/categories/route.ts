import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { listPublicCategories } from "@/modules/catalog/public";

export async function GET() {
  try {
    const categories = await listPublicCategories();
    return NextResponse.json(
      { data: categories },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/categories");
  }
}
