import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { handleApiError, problem } from "@/lib/api-problem";
import { assertSameOrigin, requireRequestPermission } from "@/modules/auth/guard";
import { uploadProductImages } from "@/modules/catalog/service";
import { enqueueImageProcessing } from "@/server/jobs/images";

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
      return problem(400, "NO_FILES", "NO_FILES", "Choose at least one image.", undefined, {
        photos: ["Choose at least one image."],
      });
    }

    const buffers: Buffer[] = [];
    for (const entry of files) {
      if (!(entry instanceof File) || entry.size === 0) {
        continue;
      }
      if (entry.size > MAX_FILE_BYTES) {
        return problem(
          400,
          "FILE_TOO_LARGE",
          "FILE_TOO_LARGE",
          `${entry.name} is larger than 8 MB.`,
          undefined,
          { photos: [`${entry.name} is larger than 8 MB.`] },
        );
      }
      buffers.push(Buffer.from(await entry.arrayBuffer()));
    }

    const product = await uploadProductImages({
      productId: id,
      buffers,
      actor: user,
      enqueueImageProcessing,
    });

    return NextResponse.json({ data: { product } }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "/api/v1/admin/products/:id/images");
  }
}
