import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { requireRequestPermission } from "@/modules/auth/guard";
import {
  getInventoryDetail,
  listStockLedger,
} from "@/modules/inventory/service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ variantId: string }> },
) {
  const { variantId } = await context.params;

  try {
    await requireRequestPermission(request, "inventory.view");
    const inventory = await getInventoryDetail(variantId);

    if (!inventory) {
      return problem(
        404,
        "VARIANT_NOT_FOUND",
        "Variant not found",
        "This inventory record does not exist.",
        `/api/v1/admin/inventory/${variantId}`,
      );
    }

    const ledger = await listStockLedger(variantId, 100);

    return NextResponse.json(
      { data: { inventory, ledger } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, `/api/v1/admin/inventory/${variantId}`);
  }
}
