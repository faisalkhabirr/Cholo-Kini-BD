import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { listActiveBanners } from "@/modules/catalog/public";

export async function GET() {
  try {
    const banners = await listActiveBanners();
    return NextResponse.json(
      { data: banners },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/banners");
  }
}
