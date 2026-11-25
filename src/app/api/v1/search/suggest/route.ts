import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { searchSuggestions } from "@/modules/catalog/public";

export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams.get("q") ?? "";
    const result = await searchSuggestions(q);
    return NextResponse.json(
      { data: result },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/search/suggest");
  }
}
