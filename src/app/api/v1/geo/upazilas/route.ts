import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, problem } from "@/lib/api-problem";
import { listUpazilas } from "@/modules/delivery/service";

const querySchema = z.object({ districtId: z.string().uuid() });

export async function GET(request: NextRequest) {
  try {
    const parsed = querySchema.safeParse({
      districtId: request.nextUrl.searchParams.get("districtId"),
    });
    if (!parsed.success) {
      return problem(400, "VALIDATION_ERROR", "Validation error", "districtId is required.", "/api/v1/geo/upazilas");
    }
    const upazilas = await listUpazilas(parsed.data.districtId);
    return NextResponse.json(
      { data: upazilas },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/geo/upazilas");
  }
}
