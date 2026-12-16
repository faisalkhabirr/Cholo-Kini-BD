import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { getPublicVariantAvailability } from "@/modules/catalog/public";
import { variantAvailabilityRequestSchema } from "@/modules/catalog/schemas";

export async function POST(request: NextRequest) {
  try {
    const limited = enforceRateLimit(request, {
      key: "cart-availability",
      limit: 120,
      windowMs: 60_000,
      instance: "/api/v1/cart/availability",
    });
    if (limited) return limited;

    const body = variantAvailabilityRequestSchema.parse(await request.json());
    const result = await getPublicVariantAvailability(body.variantIds);
    return NextResponse.json(
      { data: result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/cart/availability");
  }
}
