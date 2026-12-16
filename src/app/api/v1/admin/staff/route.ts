import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import {
  assertSameOrigin,
  requireRequestPermission,
} from "@/modules/auth/guard";
import { createStaffSchema } from "@/modules/auth/schemas";
import {
  createStaffAccount,
  listStaffAccounts,
  listStaffAudit,
} from "@/modules/auth/service";

export async function GET(request: NextRequest) {
  try {
    const { user } = await requireRequestPermission(request, "staff.manage");
    const [staff, audit] = await Promise.all([
      listStaffAccounts(user),
      listStaffAudit(user),
    ]);
    return NextResponse.json({ data: { staff, audit } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/staff");
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "staff.manage");
    const body = createStaffSchema.parse(await request.json());
    const result = await createStaffAccount({
      actor: user,
      name: body.name,
      email: body.email,
      role: body.role,
    });
    return NextResponse.json({ data: result }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/staff");
  }
}
