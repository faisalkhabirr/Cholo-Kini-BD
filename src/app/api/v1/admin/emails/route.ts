import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { requireRequestPermission } from "@/modules/auth/guard";
import { emailListQuerySchema } from "@/modules/notifications/schemas";
import { listEmailOutboxAdmin } from "@/modules/notifications/service";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "emails.manage");
    const query = emailListQuerySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      status: request.nextUrl.searchParams.get("status") ?? undefined,
      page: request.nextUrl.searchParams.get("page") ?? undefined,
      pageSize: request.nextUrl.searchParams.get("pageSize") ?? undefined,
    });
    const result = await listEmailOutboxAdmin(query);

    return NextResponse.json(
      {
        data: result.items,
        meta: {
          total: result.total,
          page: result.page,
          pageSize: result.pageSize,
          pageCount: result.pageCount,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/emails");
  }
}
