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
          sortOrder: Number(sortOrder) || 0,
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setName("");
      setSlug("");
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
    <div className="mt-8 space-y-6">
      <form onSubmit={create} className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[1fr_1fr_100px_auto]">
        <div>
          <label htmlFor="category-name" className="text-xs font-medium text-ink/60">Name</label>
          <input
            id="category-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="category-slug" className="text-xs font-medium text-ink/60">Slug (optional)</label>
          <input
            id="category-slug"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="category-sort" className="text-xs font-medium text-ink/60">Sort</label>
          <input
            id="category-sort"
            type="number"
            min="0"
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-line px-3 text-sm"
          />
        </div>
        <button type="submit" disabled={busy} className="h-10 self-end rounded-lg bg-ink px-4 text-sm text-paper disabled:opacity-50">
          Add category
        </button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-danger">{error}</p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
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
            {initialCategories.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-ink/60">
                  No categories yet.
                </td>
              </tr>
            ) : (
              initialCategories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  canDelete={canDelete}
                  onUpdate={update}
                  onDelete={remove}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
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
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-9 w-full rounded border border-line px-2"
        />
      </td>
      <td className="px-4 py-3">
        <input
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          className="h-9 w-full rounded border border-line px-2"
        />
      </td>
      <td className="px-4 py-3">
        <input
          type="number"
          min="0"
          value={sortOrder}
          onChange={(event) => setSortOrder(event.target.value)}
          className="h-9 w-20 rounded border border-line px-2"
        />
      </td>
      <td className="px-4 py-3">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
        />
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
            className="rounded border border-line px-3 py-1.5 text-xs"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => onDelete(category)}
            disabled={!canDelete}
            className="rounded border border-danger/30 px-3 py-1.5 text-xs text-danger disabled:opacity-40"
          >
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}
