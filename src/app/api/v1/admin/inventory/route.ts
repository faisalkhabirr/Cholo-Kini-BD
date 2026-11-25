import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { requireRequestPermission } from "@/modules/auth/guard";
import { inventoryListQuerySchema } from "@/modules/inventory/schemas";
import { listInventoryAdmin } from "@/modules/inventory/service";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "inventory.view");
    const query = inventoryListQuerySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      lowStock: request.nextUrl.searchParams.get("lowStock") ?? undefined,
      page: request.nextUrl.searchParams.get("page") ?? undefined,
      pageSize: request.nextUrl.searchParams.get("pageSize") ?? undefined,
    });
    const result = await listInventoryAdmin(query);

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
    return handleApiError(error, "/api/v1/admin/inventory");
  }
}
