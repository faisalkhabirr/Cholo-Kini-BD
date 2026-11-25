import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import {
  createProduct,
  listProductsAdmin,
} from "@/modules/catalog/service";
import {
  productCreateSchema,
  productListQuerySchema,
} from "@/modules/catalog/schemas";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "products.view");
    const query = productListQuerySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      status: request.nextUrl.searchParams.get("status") ?? undefined,
      categoryId: request.nextUrl.searchParams.get("categoryId") ?? undefined,
    });
    const products = await listProductsAdmin(query);
    return NextResponse.json({ data: { products } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products");
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const body = productCreateSchema.parse(await request.json());
    const product = await createProduct(body, user);
    return NextResponse.json({ data: { product } }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products");
  }
}
