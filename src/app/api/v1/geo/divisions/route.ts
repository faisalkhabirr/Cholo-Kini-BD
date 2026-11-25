import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { listDivisions } from "@/modules/delivery/service";

export async function GET() {
  try {
    const divisions = await listDivisions();
    return NextResponse.json(
      { data: divisions },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/geo/divisions");
  }
}
