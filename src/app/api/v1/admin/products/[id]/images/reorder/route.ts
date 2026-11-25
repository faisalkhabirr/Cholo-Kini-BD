import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { reorderProductImages } from "@/modules/catalog/service";
import { imageReorderSchema } from "@/modules/catalog/schemas";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.images");
    const { id } = await context.params;
    const body = imageReorderSchema.parse(await request.json());
    const product = await reorderProductImages({
      productId: id,
      imageIds: body.imageIds,
      actor: user,
    });
    return NextResponse.json({ data: { product } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/images/reorder");
  }
}
