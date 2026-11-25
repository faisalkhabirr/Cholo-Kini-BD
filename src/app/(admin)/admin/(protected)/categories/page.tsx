import { CategoryManager } from "@/components/admin/category-manager";
import { requireCurrentPermission } from "@/modules/auth/server";
import { listCategories } from "@/modules/catalog/service";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const user = await requireCurrentPermission("categories.manage");
  const categories = await listCategories();

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-accent">
        Catalogue
      </p>
      <h1 className="mt-2 font-display text-4xl">Categories</h1>
      <CategoryManager
        initialCategories={categories}
        canDelete={user.role === "OWNER"}
      />
    </main>
  );
}
