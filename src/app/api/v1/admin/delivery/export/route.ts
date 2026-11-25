import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getClientIp, getUserAgent } from "@/lib/request-meta";
import { requireRequestPermission } from "@/modules/auth/guard";
import { deliveryExportQuerySchema } from "@/modules/delivery/schemas";
import { buildDeliveryExport } from "@/modules/delivery/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireRequestPermission(request, "delivery.export");
    const query = deliveryExportQuerySchema.parse({
      status: request.nextUrl.searchParams.get("status") ?? undefined,
    });
    const result = await buildDeliveryExport({
      status: query.status,
      actor: user,
      meta: {
        ip: getClientIp(request),
        userAgent: getUserAgent(request),
      },
    });

    return new NextResponse(result.csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
        "X-Export-Count": String(result.count),
      },
    });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/delivery/export");
  }
}
