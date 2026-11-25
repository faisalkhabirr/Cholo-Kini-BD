import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { deleteProductImage, updateProductImage } from "@/modules/catalog/service";
import { imageUpdateSchema } from "@/modules/catalog/schemas";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; imageId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.images");
    const { id, imageId } = await context.params;
    const body = imageUpdateSchema.parse(await request.json());
    const product = await updateProductImage({
      productId: id,
      imageId,
      values: body,
      actor: user,
    });
    return NextResponse.json({ data: { product } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/images/:imageId");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; imageId: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const { id, imageId } = await context.params;
    const product = await deleteProductImage({
      productId: id,
      imageId,
      actor: user,
    });
    return NextResponse.json({ data: { product } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/images/:imageId");
  }
}
