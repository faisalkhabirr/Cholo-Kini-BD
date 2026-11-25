import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin } from "@/modules/auth/guard";
import { acceptInvitationSchema } from "@/modules/auth/schemas";
import { acceptInvitation } from "@/modules/auth/service";

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const body = acceptInvitationSchema.parse(await request.json());
    const result = await acceptInvitation(body);
    return NextResponse.json({ data: result });
  } catch (error) {
    return handleApiError(error, "/api/v1/auth/invitations/accept");
  }
}
