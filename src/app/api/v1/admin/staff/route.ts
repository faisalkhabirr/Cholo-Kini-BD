import { isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema/index";
import { handleApiError } from "@/lib/api-problem";
import { requireRequestPermission } from "@/modules/auth/guard";

export async function GET(request: NextRequest) {
  try {
    await requireRequestPermission(request, "staff.manage");

    const staff = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        status: users.status,
        twoFactorEnabled: users.twoFactorEnabled,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(isNull(users.deletedAt))
      .orderBy(users.createdAt);

    return NextResponse.json({ data: { staff } });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/staff");
  }
}
