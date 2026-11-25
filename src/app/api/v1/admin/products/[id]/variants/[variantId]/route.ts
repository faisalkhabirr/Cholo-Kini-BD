import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { deleteVariant, updateVariant } from "@/modules/catalog/service";
import { variantUpdateSchema } from "@/modules/catalog/schemas";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; variantId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const { id, variantId } = await context.params;
    const body = variantUpdateSchema.parse(await request.json());
    const variant = await updateVariant(id, variantId, body, user);
    return NextResponse.json({ data: { variant } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/variants/:variantId");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; variantId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const { id, variantId } = await context.params;
    await deleteVariant(id, variantId, user);
    return NextResponse.json({ data: { ok: true } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/variants/:variantId");
  }
}
