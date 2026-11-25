"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Category = { id: string; name: string };

export function ProductCreateForm({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [brand, setBrand] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [description, setDescription] = useState("");
  const [isFeatured, setIsFeatured] = useState(false);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");
  const [sku, setSku] = useState("");
  const [variantTitle, setVariantTitle] = useState("Default");
  const [price, setPrice] = useState("");
  const [compareAt, setCompareAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const priceMinor = Math.round(Number(price) * 100);
    const compareAtMinor = compareAt ? Math.round(Number(compareAt) * 100) : undefined;

    if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
      setError("Enter a valid price.");
      return;
    }
    if (compareAtMinor !== undefined && compareAtMinor < priceMinor) {
      setError("Compare-at price must be greater than or equal to the price.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug: slug || undefined,
          categoryId,
          brand: brand || undefined,
          shortDescription: shortDescription || undefined,
          description: description || undefined,
          isFeatured,
          seoTitle: seoTitle || undefined,
          seoDescription: seoDescription || undefined,
          variants: [
            {
              sku,
              title: variantTitle,
              options: {},
              priceMinor,
              compareAtPriceMinor: compareAtMinor ?? null,
              weightGrams: 0,
              isActive: true,
              sortOrder: 0,
            },
          ],
        }),
      });
      const body = (await response.json()) as {
        data?: { product?: { id: string } };
        detail?: string;
      };

      if (!response.ok || !body.data?.product) {
        setError(body.detail ?? "Could not create the product.");
        return;
      }

      router.push(`/admin/products/${body.data.product.id}`);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="name" className="text-sm font-medium">
            Name
          </label>
          <input
            id="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          />
        </div>
        <div>
          <label htmlFor="slug" className="text-sm font-medium">
            Slug (optional)
          </label>
          <input
            id="slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="auto-generated from name"
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          />
        </div>
        <div>
          <label htmlFor="categoryId" className="text-sm font-medium">
            Category
          </label>
          <select
            id="categoryId"
            required
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="brand" className="text-sm font-medium">
            Brand
          </label>
          <input
            id="brand"
            value={brand}
            onChange={(event) => setBrand(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          />
        </div>
        <div className="flex items-end gap-2 pb-2">
          <input
            id="featured"
            type="checkbox"
            checked={isFeatured}
            onChange={(event) => setIsFeatured(event.target.checked)}
          />
          <label htmlFor="featured" className="text-sm">
            Featured
          </label>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="shortDescription" className="text-sm font-medium">
            Short description
          </label>
          <input
            id="shortDescription"
            value={shortDescription}
            onChange={(event) => setShortDescription(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="description" className="text-sm font-medium">
            Description
          </label>
          <textarea
            id="description"
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-surface p-3 text-sm"
          />
        </div>
      </div>

      <div className="rounded-xl border border-line bg-surface p-5">
        <h2 className="text-lg font-medium">First variant</h2>
        <p className="mt-1 text-xs text-ink/50">
          Every product needs at least one variant. Add more on the edit screen.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sku" className="text-sm font-medium">
              SKU
            </label>
            <input
              id="sku"
              required
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
            />
          </div>
          <div>
            <label htmlFor="variantTitle" className="text-sm font-medium">
              Variant title
            </label>
            <input
              id="variantTitle"
              required
              value={variantTitle}
              onChange={(event) => setVariantTitle(event.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
            />
          </div>
          <div>
            <label htmlFor="price" className="text-sm font-medium">
              Price (৳)
            </label>
            <input
              id="price"
              type="number"
              min="1"
              step="0.01"
              required
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
            />
          </div>
          <div>
            <label htmlFor="compareAt" className="text-sm font-medium">
              Compare-at price (৳, optional)
            </label>
            <input
              id="compareAt"
              type="number"
              min="0"
              step="0.01"
              value={compareAt}
              onChange={(event) => setCompareAt(event.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="seoTitle" className="text-sm font-medium">
            SEO title
          </label>
          <input
            id="seoTitle"
            value={seoTitle}
            onChange={(event) => setSeoTitle(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          />
        </div>
        <div>
          <label htmlFor="seoDescription" className="text-sm font-medium">
            SEO description
          </label>
          <input
            id="seoDescription"
            value={seoDescription}
            onChange={(event) => setSeoDescription(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
          />
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={busy}
        className="h-12 rounded-lg bg-ink px-6 text-sm font-medium text-paper disabled:opacity-50"
      >
        {busy ? "Creating…" : "Create draft"}
      </button>
    </form>
  );
}
