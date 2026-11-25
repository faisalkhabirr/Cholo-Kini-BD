import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, problem } from "@/lib/api-problem";
import { listDistricts } from "@/modules/delivery/service";

const querySchema = z.object({ divisionId: z.string().uuid() });

export async function GET(request: NextRequest) {
  try {
    const parsed = querySchema.safeParse({
      divisionId: request.nextUrl.searchParams.get("divisionId"),
    });
    if (!parsed.success) {
      return problem(400, "VALIDATION_ERROR", "Validation error", "divisionId is required.", "/api/v1/geo/districts");
    }
    const districts = await listDistricts(parsed.data.divisionId);
    return NextResponse.json(
      { data: districts },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/geo/districts");
  }
}
