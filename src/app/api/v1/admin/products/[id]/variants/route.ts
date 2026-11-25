import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { createVariant } from "@/modules/catalog/service";
import { variantInputSchema } from "@/modules/catalog/schemas";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.manage");
    const { id } = await context.params;
    const body = variantInputSchema.parse(await request.json());
    const variant = await createVariant(id, body, user);
    return NextResponse.json({ data: { variant } }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/variants");
  }
}
