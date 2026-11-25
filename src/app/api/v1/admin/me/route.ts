import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { requireRequestUser } from "@/modules/auth/guard";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireRequestUser(request);
    return NextResponse.json({ data: { user } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/me");
  }
}
