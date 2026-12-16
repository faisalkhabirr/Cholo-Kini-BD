import { notFound } from "next/navigation";
import { ProductEditor } from "@/components/admin/product-editor";
import { hasPermission } from "@/modules/auth/permissions";
import { requireCurrentPermission } from "@/modules/auth/server";
import { getProductAdmin, listCategories } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireCurrentPermission("products.view");
  const { id } = await params;

  let product;
  try {
    product = await getProductAdmin(id);
  } catch {
    notFound();
  }

  const categories = await listCategories();
  const canManage = hasPermission(user.role, "products.manage");

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <ProductEditor
        initialProduct={product}
        categories={categories}
        canManage={canManage}
        canUpload={hasPermission(user.role, "products.images")}
        canDeleteImages={canManage}
      />
    </main>
  );
}
