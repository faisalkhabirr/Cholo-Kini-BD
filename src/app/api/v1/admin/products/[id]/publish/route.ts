import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { publishProduct } from "@/modules/catalog/service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const { id } = await context.params;
    const product = await publishProduct(id, user);
    return NextResponse.json({ data: { product } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/publish");
  }
}
