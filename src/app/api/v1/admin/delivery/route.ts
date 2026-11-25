import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { requireRequestPermission } from "@/modules/auth/guard";
import { getDeliveryQueue } from "@/modules/delivery/service";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "delivery.view");
    const data = await getDeliveryQueue();
    return NextResponse.json(
      { data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/delivery");
  }
}
