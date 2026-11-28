"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductImage } from "@/components/product/product-image";
import type { AdminProduct } from "@/modules/catalog/service";

type Category = { id: string; name: string };

type BasicFields = {
  name: string;
  slug: string;
  categoryId: string;
  brand: string;
  shortDescription: string;
  description: string;
  isFeatured: boolean;
  seoTitle: string;
  seoDescription: string;
};

function fromProduct(product: AdminProduct): BasicFields {
  return {
    name: product.name,
    slug: product.slug,
    categoryId: product.categoryId,
    brand: product.brand ?? "",
    shortDescription: product.shortDescription ?? "",
    description: product.description ?? "",
    isFeatured: product.isFeatured,
    seoTitle: product.seoTitle ?? "",
    seoDescription: product.seoDescription ?? "",
  };
}

function toMinor(value: string): number {
  return Math.round(Number(value) * 100);
}

function toTaka(minor: number): string {
  return (minor / 100).toFixed(2);
}

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as
    | { detail?: string }
    | null;
  return body?.detail ?? "Request failed.";
}

export function ProductEditor({
  initialProduct,
  categories,
  canManage,
  canUpload,
  canDeleteImages,
}: {
  initialProduct: AdminProduct;
  categories: Category[];
  canManage: boolean;
  canUpload: boolean;
  canDeleteImages: boolean;
}) {
  const [product, setProduct] = useState(initialProduct);
  const [basic, setBasic] = useState<BasicFields>(() => fromProduct(initialProduct));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newVariant, setNewVariant] = useState({
    sku: "",
    title: "Default",
    price: "",
    compareAt: "",
  });

  useEffect(() => {
    setBasic(fromProduct(product));
  }, [product]);

  async function reload() {
    const response = await fetch(`/api/v1/admin/products/${product.id}`);
    const body = (await response.json()) as { data?: { product?: AdminProduct }; detail?: string };
    if (response.ok && body.data?.product) {
      setProduct(body.data.product);
    }
  }

  async function saveBasic(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...basic,
          slug: basic.slug || undefined,
          brand: basic.brand || undefined,
          shortDescription: basic.shortDescription || undefined,
          description: basic.description || undefined,
          seoTitle: basic.seoTitle || undefined,
          seoDescription: basic.seoDescription || undefined,
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const body = (await response.json()) as { data?: { product?: AdminProduct } };
      if (body.data?.product) setProduct(body.data.product);
    } catch {
      setError("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/publish`, {
        method: "POST",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/archive`, {
        method: "POST",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function addVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const priceMinor = toMinor(newVariant.price);
      const compareAtMinor = newVariant.compareAt
        ? toMinor(newVariant.compareAt)
        : null;
      const response = await fetch(`/api/v1/admin/products/${product.id}/variants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: newVariant.sku,
          title: newVariant.title,
          options: {},
          priceMinor,
          compareAtPriceMinor: compareAtMinor,
          weightGrams: 0,
          isActive: true,
          sortOrder: product.variants.length,
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setNewVariant({ sku: "", title: "Default", price: "", compareAt: "" });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function uploadImages(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setError(null);
    setBusy(true);
    const form = new FormData();
    for (const file of Array.from(files)) {
      form.append("files", file);
    }

    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/images`, {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const body = (await response.json()) as { data?: { product?: AdminProduct } };
      if (body.data?.product) setProduct(body.data.product);
    } catch {
      setError("Network error during upload.");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function updateImage(
    imageId: string,
    values: { alt?: string; isPrimary?: boolean },
  ) {
    setError(null);
    const response = await fetch(
      `/api/v1/admin/products/${product.id}/images/${imageId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      },
    );
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const body = (await response.json()) as { data?: { product?: AdminProduct } };
    if (body.data?.product) setProduct(body.data.product);
  }

  async function moveImage(imageId: string, direction: -1 | 1) {
    const ids = product.images.map((image) => image.id);
    const index = ids.indexOf(imageId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];

    const response = await fetch(
      `/api/v1/admin/products/${product.id}/images/reorder`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageIds: ids }),
      },
    );
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const body = (await response.json()) as { data?: { product?: AdminProduct } };
    if (body.data?.product) setProduct(body.data.product);
  }

  async function deleteImage(imageId: string) {
    if (!window.confirm("Delete this image and all its R2 variants?")) return;
    setError(null);
    const response = await fetch(
      `/api/v1/admin/products/${product.id}/images/${imageId}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const body = (await response.json()) as { data?: { product?: AdminProduct } };
    if (body.data?.product) setProduct(body.data.product);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/products" className="text-sm underline">
            ← Products
          </Link>
          <h1 className="mt-3 font-display text-4xl">{product.name}</h1>
          <p className="mt-1 text-sm text-ink/60">
            {product.status} · {product.slug}
          </p>
        </div>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={publish}
              disabled={busy || product.status === "ACTIVE"}
              className="rounded-lg bg-ink px-4 py-2 text-sm text-paper disabled:opacity-40"
            >
              Publish
            </button>
            <button
              type="button"
              onClick={archive}
              disabled={busy || product.status === "ARCHIVED"}
              className="rounded-lg border border-line px-4 py-2 text-sm disabled:opacity-40"
            >
              Archive
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <section className="rounded-xl border border-line bg-surface p-6">
        <h2 className="text-lg font-medium">Basic details</h2>
        <form onSubmit={saveBasic} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="text-sm font-medium">Name</label>
              <input
                id="name"
                required
                value={basic.name}
                onChange={(event) => setBasic({ ...basic, name: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              />
            </div>
            <div>
              <label htmlFor="slug" className="text-sm font-medium">Slug</label>
              <input
                id="slug"
                value={basic.slug}
                onChange={(event) => setBasic({ ...basic, slug: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              />
            </div>
            <div>
              <label htmlFor="categoryId" className="text-sm font-medium">Category</label>
              <select
                id="categoryId"
                value={basic.categoryId}
                onChange={(event) => setBasic({ ...basic, categoryId: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="brand" className="text-sm font-medium">Brand</label>
              <input
                id="brand"
                value={basic.brand}
                onChange={(event) => setBasic({ ...basic, brand: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="shortDescription" className="text-sm font-medium">Short description</label>
              <input
                id="shortDescription"
                value={basic.shortDescription}
                onChange={(event) => setBasic({ ...basic, shortDescription: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="description" className="text-sm font-medium">Description</label>
              <textarea
                id="description"
                rows={5}
                value={basic.description}
                onChange={(event) => setBasic({ ...basic, description: event.target.value })}
                className="mt-1 w-full rounded-lg border border-line bg-surface p-3 text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                id="isFeatured"
                type="checkbox"
                checked={basic.isFeatured}
                onChange={(event) => setBasic({ ...basic, isFeatured: event.target.checked })}
              />
              <label htmlFor="isFeatured" className="text-sm">Featured</label>
            </div>
            <div>
              <label htmlFor="seoTitle" className="text-sm font-medium">SEO title</label>
              <input
                id="seoTitle"
                value={basic.seoTitle}
                onChange={(event) => setBasic({ ...basic, seoTitle: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="seoDescription" className="text-sm font-medium">SEO description</label>
              <input
                id="seoDescription"
                value={basic.seoDescription}
                onChange={(event) => setBasic({ ...basic, seoDescription: event.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy || !canManage}
            className="rounded-lg bg-ink px-4 py-2 text-sm text-paper disabled:opacity-40"
          >
            Save details
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-line bg-surface p-6">
        <h2 className="text-lg font-medium">Variants</h2>
        <div className="mt-4 space-y-3">
          {product.variants.map((variant) => (
            <VariantRow
              key={variant.id}
              productId={product.id}
              variant={variant}
              canManage={canManage}
              onChanged={reload}
              onError={setError}
            />
          ))}
        </div>
        {canManage ? (
          <form onSubmit={addVariant} className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-5">
            <input
              required
              placeholder="SKU"
              value={newVariant.sku}
              onChange={(event) => setNewVariant({ ...newVariant, sku: event.target.value })}
              className="h-10 rounded-lg border border-line px-3 text-sm"
            />
            <input
              required
              placeholder="Title"
              value={newVariant.title}
              onChange={(event) => setNewVariant({ ...newVariant, title: event.target.value })}
              className="h-10 rounded-lg border border-line px-3 text-sm"
            />
            <input
              required
              type="number"
              min="1"
              step="0.01"
              placeholder="Price ৳"
              value={newVariant.price}
              onChange={(event) => setNewVariant({ ...newVariant, price: event.target.value })}
              className="h-10 rounded-lg border border-line px-3 text-sm"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Compare ৳"
              value={newVariant.compareAt}
              onChange={(event) => setNewVariant({ ...newVariant, compareAt: event.target.value })}
              className="h-10 rounded-lg border border-line px-3 text-sm"
            />
            <button type="submit" disabled={busy} className="h-10 rounded-lg border border-line text-sm">
              Add variant
            </button>
          </form>
        ) : null}
      </section>

      <section className="rounded-xl border border-line bg-surface p-6">
        <h2 className="text-lg font-medium">Images</h2>
        <p className="mt-1 text-xs text-ink/60">
          JPEG, PNG, or WebP. Max 10 images, 8 MB each.
        </p>
        {canUpload ? (
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={uploadImages}
            disabled={busy}
            className="mt-4 block text-sm"
          />
        ) : null}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {product.images.map((image) => (
            <ImageCard
              key={image.id}
              image={image}
              canUpload={canUpload}
              canDelete={canDeleteImages}
              onUpdate={updateImage}
              onMove={moveImage}
              onDelete={deleteImage}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function VariantRow({
  productId,
  variant,
  canManage,
  onChanged,
  onError,
}: {
  productId: string;
  variant: AdminProduct["variants"][number];
  canManage: boolean;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [price, setPrice] = useState(toTaka(variant.priceMinor));
  const [compareAt, setCompareAt] = useState(
    variant.compareAtPriceMinor === null ? "" : toTaka(variant.compareAtPriceMinor),
  );
  const [active, setActive] = useState(variant.isActive);

  async function save() {
    const response = await fetch(
      `/api/v1/admin/products/${productId}/variants/${variant.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          priceMinor: toMinor(price),
          compareAtPriceMinor: compareAt ? toMinor(compareAt) : null,
          isActive: active,
        }),
      },
    );
    if (!response.ok) {
      onError(await readError(response));
      return;
    }
    await onChanged();
  }

  async function remove() {
    if (!window.confirm(`Delete variant ${variant.sku}?`)) return;
    const response = await fetch(
      `/api/v1/admin/products/${productId}/variants/${variant.id}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      onError(await readError(response));
      return;
    }
    await onChanged();
  }

  return (
    <div className="grid items-center gap-3 rounded-lg border border-line p-3 text-sm sm:grid-cols-6">
      <div>
        <p className="font-medium">{variant.sku}</p>
        <p className="text-xs text-ink/60">{variant.title}</p>
      </div>
      <div>
        <p className="text-xs text-ink/60">Price ৳</p>
        <input
          type="number"
          min="0"
          step="0.01"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          disabled={!canManage}
          className="mt-1 h-9 w-full rounded border border-line px-2"
        />
      </div>
      <div>
        <p className="text-xs text-ink/60">Compare ৳</p>
        <input
          type="number"
          min="0"
          step="0.01"
          value={compareAt}
          onChange={(event) => setCompareAt(event.target.value)}
          disabled={!canManage}
          className="mt-1 h-9 w-full rounded border border-line px-2"
        />
      </div>
      <div>
        <p className="text-xs text-ink/60">Stock</p>
        <p className="mt-2">{variant.available} available</p>
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
          disabled={!canManage}
        />
        Active
      </label>
      {canManage ? (
        <div className="flex gap-2">
          <button type="button" onClick={save} className="rounded border border-line px-3 py-1.5">
            Save
          </button>
          <button type="button" onClick={remove} className="rounded border border-danger/30 px-3 py-1.5 text-danger">
            Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ImageCard({
  image,
  canUpload,
  canDelete,
  onUpdate,
  onMove,
  onDelete,
}: {
  image: AdminProduct["images"][number];
  canUpload: boolean;
  canDelete: boolean;
  onUpdate: (id: string, values: { alt?: string; isPrimary?: boolean }) => Promise<void>;
  onMove: (id: string, direction: -1 | 1) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [alt, setAlt] = useState(image.alt);

  return (
    <div className="rounded-lg border border-line p-3">
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-sand">
        <ProductImage
          src={image.thumbUrl}
          alt={image.alt || "Product image"}
          width={image.width}
          height={image.height}
          sizes="200px"
          className="h-full w-full object-cover"
        />
      </div>
      <input
        value={alt}
        onChange={(event) => setAlt(event.target.value)}
        placeholder="Alt text"
        className="mt-3 h-9 w-full rounded border border-line px-2 text-xs"
        disabled={!canUpload}
      />
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => onUpdate(image.id, { alt })}
          disabled={!canUpload}
          className="rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          Save alt
        </button>
        <button
          type="button"
          onClick={() => onUpdate(image.id, { isPrimary: true })}
          disabled={!canUpload || image.isPrimary}
          className="rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          {image.isPrimary ? "Primary" : "Set primary"}
        </button>
        <button
          type="button"
          onClick={() => onMove(image.id, -1)}
          disabled={!canUpload}
          className="rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={() => onMove(image.id, 1)}
          disabled={!canUpload}
          className="rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          ↓
        </button>
        <button
          type="button"
          onClick={() => onDelete(image.id)}
          disabled={!canDelete}
          className="rounded border border-danger/30 px-2 py-1 text-danger disabled:opacity-40"
        >
          Delete
        </button>
      </div>
    </div>
  );
}
