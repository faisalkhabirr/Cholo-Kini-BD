import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { uploadProductImages } from "@/modules/catalog/service";

const MAX_FILE_BYTES = 8 * 1024 * 1024;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    assertSameOrigin(request);
    const { user } = await requireRequestPermission(request, "products.images");
    const { id } = await context.params;

    const form = await request.formData();
    const files = form.getAll("files");
    if (files.length === 0) {
      return NextResponse.json(
        {
          type: "https://cholokinibd.shop/problems/no-files",
          title: "NO_FILES",
          status: 400,
          detail: "Choose at least one image.",
          code: "NO_FILES",
        },
        { status: 400, headers: { "content-type": "application/problem+json" } },
      );
    }

    const buffers: Buffer[] = [];
    for (const entry of files) {
      if (!(entry instanceof File) || entry.size === 0) {
        continue;
      }
      if (entry.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          {
            type: "https://cholokinibd.shop/problems/file-too-large",
            title: "FILE_TOO_LARGE",
            status: 400,
            detail: `${entry.name} is larger than 8 MB.`,
            code: "FILE_TOO_LARGE",
          },
          { status: 400, headers: { "content-type": "application/problem+json" } },
        );
      }
      buffers.push(Buffer.from(await entry.arrayBuffer()));
    }

    const product = await uploadProductImages({
      productId: id,
      buffers,
      actor: user,
    });

    return NextResponse.json({ data: { product } }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/images");
  }
}
