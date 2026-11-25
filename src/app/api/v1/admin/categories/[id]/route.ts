import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { deleteCategory, updateCategory } from "@/modules/catalog/service";
import { categoryUpdateSchema } from "@/modules/catalog/schemas";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "categories.manage");
    const { id } = await context.params;
    const body = categoryUpdateSchema.parse(await request.json());
    const category = await updateCategory(id, body, user);
    return NextResponse.json({ data: { category } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/categories/:id");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "categories.manage");
    const { id } = await context.params;
    await deleteCategory(id, user);
    return NextResponse.json({ data: { ok: true } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/categories/:id");
  }
}
