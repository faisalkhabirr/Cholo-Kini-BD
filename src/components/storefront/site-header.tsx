import { getCachedCategories } from "@/modules/catalog/cached";
import { HeaderClient } from "./header-client";

export async function SiteHeader() {
  const categories = await getCachedCategories();

  return (
    <HeaderClient
      categories={categories.map(({ id, name, slug }) => ({
        id,
        name,
        slug,
      }))}
    />
  );
}
