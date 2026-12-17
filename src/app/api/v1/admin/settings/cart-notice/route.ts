import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getRequestMeta } from "@/modules/auth/guard";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { cartNoticeUpdateSchema } from "@/modules/settings/schemas";
import { readCartNotice, updateCartNotice } from "@/modules/settings/service";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "settings.manage");
    const cartNotice = await readCartNotice();
    return NextResponse.json(
      { data: { cartNotice } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/settings/cart-notice");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "settings.manage");
    const body = cartNoticeUpdateSchema.parse(await request.json());
    const cartNotice = await updateCartNotice({
      cartNotice: body.cartNotice,
      actor: user,
      meta: getRequestMeta(request),
    });
    return NextResponse.json(
      { data: { cartNotice } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/settings/cart-notice");
  }
}
