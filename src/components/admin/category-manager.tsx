"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type Category = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string | null;
  imageKey: string | null;
  sortOrder: number;
  isActive: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
};

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as
    | { detail?: string }
    | null;
  return body?.detail ?? "Request failed.";
}

function CategoryFields({
  category,
  name,
  setName,
  slug,
  setSlug,
  sortOrder,
  setSortOrder,
  isActive,
  setIsActive,
}: {
  category: Category;
  name: string;
  setName: (value: string) => void;
  slug: string;
  setSlug: (value: string) => void;
  sortOrder: string;
  setSortOrder: (value: string) => void;
  isActive: boolean;
  setIsActive: (value: boolean) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`category-name-${category.id}`} className="text-xs font-medium text-ink/60">
          Name
        </label>
        <input
          id={`category-name-${category.id}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
        />
      </div>
      <div>
        <label htmlFor={`category-slug-${category.id}`} className="text-xs font-medium text-ink/60">
          Slug
        </label>
        <input
          id={`category-slug-${category.id}`}
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
        />
      </div>
      <div>
        <label htmlFor={`category-sort-${category.id}`} className="text-xs font-medium text-ink/60">
          Sort
        </label>
        <input
          id={`category-sort-${category.id}`}
          type="number"
          min="0"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
          className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
        />
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2 self-end text-sm">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
          className="h-5 w-5 accent-ink"
        />
        Active
      </label>
    </div>
  );
}

export function CategoryManager({
  initialCategories,
  canDelete,
}: {
  initialCategories: Category[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [parentId, setParentId] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [sortOrder, setSortOrder] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug: slug || undefined,
          parentId: parentId || undefined,
          description: description.trim() || undefined,
          sortOrder: Number(sortOrder) || 0,
          isActive,
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setName("");
      setSlug("");
      setParentId("");
      setDescription("");
      setIsActive(true);
      setSortOrder("0");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function update(category: Category, values: Partial<Category>) {
    setError(null);
    const response = await fetch(`/api/v1/admin/categories/${category.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: values.name,
        slug: values.slug,
        sortOrder: values.sortOrder,
        isActive: values.isActive,
      }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    router.refresh();
  }

  async function remove(category: Category) {
    if (!window.confirm(`Delete category “${category.name}”?`)) return;
    setError(null);
    const response = await fetch(`/api/v1/admin/categories/${category.id}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    router.refresh();
  }

  return (
    <div className="mt-6 space-y-5">
      <form
        onSubmit={create}
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2"
      >
        <div>
          <label htmlFor="category-name" className="text-xs font-medium text-ink/60">
            Name
          </label>
          <input
            id="category-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div>
          <label htmlFor="category-slug" className="text-xs font-medium text-ink/60">
            Slug (optional)
          </label>
          <input
            id="category-slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div>
          <label htmlFor="category-parent" className="text-xs font-medium text-ink/60">
            Parent category (optional)
          </label>
          <select
            id="category-parent"
            value={parentId}
            onChange={(event) => setParentId(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          >
            <option value="">No parent</option>
            {initialCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="category-sort" className="text-xs font-medium text-ink/60">
            Sort
          </label>
          <input
            id="category-sort"
            type="number"
            min="0"
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
            className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="category-description" className="text-xs font-medium text-ink/60">
            Description (optional)
          </label>
          <textarea
            id="category-description"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-surface p-3 text-base"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
              className="h-5 w-5 accent-ink"
            />
            Active
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-lg bg-ink px-4 text-sm font-medium text-paper disabled:opacity-50"
          >
            Add category
          </button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {initialCategories.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-ink/60">
          No categories yet.
        </p>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {initialCategories.map((category) => (
              <CategoryCard
                key={category.id}
                category={category}
                canDelete={canDelete}
                onUpdate={update}
                onDelete={remove}
              />
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-line bg-sand/40 text-xs uppercase tracking-wide text-ink/60">
                <tr>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Sort</th>
                  <th className="px-4 py-3">Active</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {initialCategories.map((category) => (
                  <CategoryRow
                    key={category.id}
                    category={category}
                    canDelete={canDelete}
                    onUpdate={update}
                    onDelete={remove}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function CategoryRow({
  category,
  canDelete,
  onUpdate,
  onDelete,
}: {
  category: Category;
  canDelete: boolean;
  onUpdate: (category: Category, values: Partial<Category>) => Promise<void>;
  onDelete: (category: Category) => Promise<void>;
}) {
  const [name, setName] = useState(category.name);
  const [slug, setSlug] = useState(category.slug);
  const [sortOrder, setSortOrder] = useState(String(category.sortOrder));
  const [isActive, setIsActive] = useState(category.isActive);

  return (
    <tr className="border-b border-line last:border-0">
      <td className="px-4 py-3">
        <input
          aria-label={`Name for ${category.name}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-11 w-full rounded-lg border border-line bg-surface px-2 text-base"
        />
      </td>
      <td className="px-4 py-3">
        <input
          aria-label={`Slug for ${category.name}`}
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          className="h-11 w-full rounded-lg border border-line bg-surface px-2 text-base"
        />
      </td>
      <td className="px-4 py-3">
        <input
          aria-label={`Sort order for ${category.name}`}
          type="number"
          min="0"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
          className="h-11 w-24 rounded-lg border border-line bg-surface px-2 text-base"
        />
      </td>
      <td className="px-4 py-3">
        <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
          <input
            aria-label={`Active for ${category.name}`}
            type="checkbox"
            checked={isActive}
            onChange={(event) => setIsActive(event.target.checked)}
            className="h-5 w-5 accent-ink"
          />
        </label>
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdate(category, {
                name,
                slug,
                sortOrder: Number(sortOrder) || 0,
                isActive,
              })
            }
            className="min-h-11 rounded-lg border border-line px-3 text-sm"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => onDelete(category)}
            disabled={!canDelete}
            className="min-h-11 rounded-lg border border-danger/30 px-3 text-sm text-danger disabled:opacity-40"
          >
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}

function CategoryCard({
  category,
  canDelete,
  onUpdate,
  onDelete,
}: {
  category: Category;
  canDelete: boolean;
  onUpdate: (category: Category, values: Partial<Category>) => Promise<void>;
  onDelete: (category: Category) => Promise<void>;
}) {
  const [name, setName] = useState(category.name);
  const [slug, setSlug] = useState(category.slug);
  const [sortOrder, setSortOrder] = useState(String(category.sortOrder));
  const [isActive, setIsActive] = useState(category.isActive);

  return (
    <article className="rounded-xl border border-line bg-surface p-4">
      <CategoryFields
        category={category}
        name={name}
        setName={setName}
        slug={slug}
        setSlug={setSlug}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        isActive={isActive}
        setIsActive={setIsActive}
      />
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() =>
            onUpdate(category, {
              name,
              slug,
              sortOrder: Number(sortOrder) || 0,
              isActive,
            })
          }
          className="min-h-11 rounded-lg border border-line px-3 text-sm"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => onDelete(category)}
          disabled={!canDelete}
          className="min-h-11 rounded-lg border border-danger/30 px-3 text-sm text-danger disabled:opacity-40"
        >
          Delete
        </button>
      </div>
    </article>
  );
}
