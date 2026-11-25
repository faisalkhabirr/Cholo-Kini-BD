import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { getCheckoutQuote } from "@/modules/checkout/service";
import { quoteRequestSchema } from "@/modules/checkout/schemas";

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const parsed = quoteRequestSchema.parse(body);
    const quote = await getCheckoutQuote(parsed);

    return NextResponse.json(
      { data: quote },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleApiError(error, "/api/v1/checkout/quote");
  }
}
