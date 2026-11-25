import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { createCategory, listCategories } from "@/modules/catalog/service";
import { categoryCreateSchema } from "@/modules/catalog/schemas";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "products.view");
    const categories = await listCategories();
    return NextResponse.json({ data: { categories } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/categories");
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "categories.manage");
    const body = categoryCreateSchema.parse(await request.json());
    const category = await createCategory(body, user);
    return NextResponse.json({ data: { category } }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/categories");
  }
}
