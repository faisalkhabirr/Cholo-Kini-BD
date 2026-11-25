import Link from "next/link";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listCategories } from "@/modules/catalog/service";
import { ProductCreateForm } from "@/components/admin/product-create-form";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  await requireCurrentPermission("products.manage");
  const categories = await listCategories();

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <Link href="/admin/products" className="text-sm underline">
        ← Products
      </Link>
      <h1 className="mt-4 font-display text-4xl">New product</h1>
      <p className="mt-2 text-sm text-ink/60">
        Create a draft, then add variants and images on the edit screen.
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
        <ProductCreateForm categories={categories} />
      )}
    </main>
  );
}
