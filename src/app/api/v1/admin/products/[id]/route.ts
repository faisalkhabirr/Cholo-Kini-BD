import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import {
  assertSameOrigin,
  requireRequestPermission,
  requireRequestUser,
} from "@/modules/auth/guard";
import {
  deleteProduct,
  getProductAdmin,
  updateProduct,
} from "@/modules/catalog/service";
import { productUpdateSchema } from "@/modules/catalog/schemas";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireRequestPermission(request, "products.view");
    const { id } = await context.params;
    const product = await getProductAdmin(id);
    return NextResponse.json({ data: { product } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const { id } = await context.params;
    const body = productUpdateSchema.parse(await request.json());
    const product = await updateProduct(id, body, user);
    return NextResponse.json({ data: { product } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestUser(request);
    if (user.role !== "OWNER") {
      return problem(
        403,
        "FORBIDDEN",
        "FORBIDDEN",
        "Only the Owner can delete a product.",
        "/api/v1/admin/products/:id",
      );
    }
    const { id } = await context.params;
    await deleteProduct(id, user);
    return NextResponse.json({ data: { ok: true } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id");
  }
}
