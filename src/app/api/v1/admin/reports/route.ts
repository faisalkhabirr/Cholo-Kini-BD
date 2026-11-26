import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { requireRequestPermission } from "@/modules/auth/guard";
import { resolveReportRange } from "@/modules/reports/range";
import { getReportData } from "@/modules/reports/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireRequestPermission(request, "reports.view");
    const resolved = resolveReportRange({
      from: request.nextUrl.searchParams.get("from") ?? undefined,
      to: request.nextUrl.searchParams.get("to") ?? undefined,
    });

    if (!resolved.ok) {
      return problem(
        400,
        "INVALID_REPORT_RANGE",
        "Invalid report range",
        resolved.error,
        "/api/v1/admin/reports",
      );
    }

    const data = await getReportData({ range: resolved.range, viewer: user });
    return NextResponse.json(
      { data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/reports");
  }
}
