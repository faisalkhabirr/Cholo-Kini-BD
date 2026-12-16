import Link from "next/link";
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
        className="inline-flex min-h-11 items-center text-sm underline"
      >
        ← Products
      </Link>
      <h1 className="mt-3 font-display text-3xl sm:text-4xl">Add product</h1>
      <p className="mt-2 text-sm text-ink/60">
        Add photos and the basics. Publish now, or save as a draft and finish later.
      </p>

      {categories.length === 0 ? (
        <div className="mt-8 rounded-xl border border-line bg-surface p-6">
          <p className="text-sm">
            Create a category first.{" "}
            <Link href="/admin/categories" className="underline">
              Go to categories
            </Link>
            .
          </p>
        </div>
      ) : (
        <ProductCreateForm categories={categories} canUpload={canUpload} />
      )}
    </main>
  );
}
