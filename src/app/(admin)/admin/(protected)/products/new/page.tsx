import Link from "next/link";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { hasPermission } from "@/modules/auth/permissions";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listCategories } from "@/modules/catalog/service";
import { ProductCreateForm } from "@/components/admin/product-create-form";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const user = await requireCurrentPermission("products.manage");
  const categories = await listCategories();
  const canUpload = hasPermission(user.role, "products.images");

  return (
    <main className="mx-auto max-w-3xl px-4 pb-8 pt-6 sm:px-6 sm:py-10">
      <Link
        href="/admin/products"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm underline"
      >
        <ArrowLeftIcon className="h-4 w-4" />
        Products
      </Link>
      <h1 className="mt-3 font-display text-3xl sm:text-4xl">Add product</h1>
      <p className="mt-2 text-sm text-ink/60">
        Add photos and the basics. Publish now, or save as a draft and finish later.
      </p>

      <ProductCreateForm categories={categories} canUpload={canUpload} />
    </main>
  );
}
