import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { searchSuggestions } from "@/modules/catalog/public";

const suggestQuerySchema = z.object({
  q: z.string().trim().max(120).default(""),
});

export async function GET(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "search-suggest",
      limit: 60,
      windowMs: 60_000,
      instance: "/api/v1/search/suggest",
    });
    if (limited) return limited;

    const query = suggestQuerySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
    });
    const result = await searchSuggestions(query.q);
    return NextResponse.json(
      { data: result },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/search/suggest");
  }
}
