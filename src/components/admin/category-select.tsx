"use client";

import { useRef, useState } from "react";
import { readApiError } from "@/lib/api-error";
import { useToast } from "./toast-provider";

type CategoryOption = { id: string; name: string };

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function CategorySelect({
  id,
  label = "Category",
  categories,
  value,
  onChange,
  disabled = false,
  error,
  errorId,
}: {
  id: string;
  label?: string;
  categories: CategoryOption[];
  value: string;
  onChange: (categoryId: string) => void;
  disabled?: boolean;
  error?: string;
  errorId?: string;
}) {
  const toast = useToast();
  const nameRef = useRef<HTMLInputElement>(null);
  const [options, setOptions] = useState(categories);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    slug?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function createCategory() {
    if (busy || disabled) return;
    setFormError(null);
    const trimmedName = name.trim();
    const trimmedSlug = slug.trim();
    const errors: { name?: string; slug?: string } = {};
    if (!trimmedName) errors.name = "Enter a category name.";
    if (trimmedSlug && !SLUG_PATTERN.test(trimmedSlug)) {
      errors.slug = "Use lowercase letters, numbers, and hyphens.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const first = errors.name ? nameRef.current : document.getElementById(`${id}-new-slug`);
      window.requestAnimationFrame(() => first?.focus());
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          slug: trimmedSlug || undefined,
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response);
        const mapped: { name?: string; slug?: string } = {};
        for (const [key, messages] of Object.entries(parsed.errors)) {
          if (key === "name") mapped.name = messages[0];
          else if (key === "slug") mapped.slug = messages[0];
        }
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
          const first = mapped.name ? nameRef.current : document.getElementById(`${id}-new-slug`);
          window.requestAnimationFrame(() => first?.focus());
        } else {
          setFormError(parsed.message);
        }
        toast.error(parsed.message);
        return;
      }
      const body = (await response.json()) as {
        data?: { category?: { id: string; name: string } };
      };
      const category = body.data?.category;
      if (!category?.id) {
        const message = "Could not read the created category.";
        setFormError(message);
        toast.error(message);
        return;
      }
      setOptions((previous) =>
        previous.some((item) => item.id === category.id)
          ? previous
          : [...previous, { id: category.id, name: category.name }],
      );
      onChange(category.id);
      setOpen(false);
      setName("");
      setSlug("");
      setFieldErrors({});
      setFormError(null);
      toast.success("Category added.");
    } catch {
      const message = "Network error. Category was not created.";
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function handleEnter(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void createCategory();
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {!disabled ? (
          <button
            type="button"
            onClick={() => {
              setOpen((previous) => !previous);
              setFormError(null);
              if (!open) {
                window.requestAnimationFrame(() => nameRef.current?.focus());
              }
            }}
            aria-expanded={open}
            aria-controls={`${id}-new-category`}
            className="inline-flex min-h-11 items-center text-xs font-medium underline"
          >
            + New category
          </button>
        ) : null}
      </div>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error && errorId ? errorId : undefined}
        className={`mt-1.5 h-11 w-full rounded-lg border bg-surface px-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
          error ? "border-danger" : "border-line"
        }`}
      >
        <option value="">Choose a category</option>
        {options.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
      {error && errorId ? (
        <p id={errorId} role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      ) : null}

      {open && !disabled ? (
        <div
          id={`${id}-new-category`}
          className="mt-3 rounded-lg border border-line bg-paper p-3"
        >
          <p className="text-sm font-medium">Add a new category</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor={`${id}-new-name`}
                className="text-xs font-medium text-ink/60"
              >
                Category name
              </label>
              <input
                ref={nameRef}
                id={`${id}-new-name`}
                value={name}
                maxLength={120}
                onChange={(event) => {
                  setName(event.target.value);
                  if (fieldErrors.name) {
                    setFieldErrors((previous) => ({ ...previous, name: undefined }));
                  }
                }}
                onKeyDown={handleEnter}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.name)}
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
                  fieldErrors.name ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.name ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>
            <div className="min-w-0">
              <label
                htmlFor={`${id}-new-slug`}
                className="text-xs font-medium text-ink/60"
              >
                Slug (optional)
              </label>
              <input
                id={`${id}-new-slug`}
                value={slug}
                maxLength={120}
                placeholder="auto from name"
                onChange={(event) => {
                  setSlug(event.target.value);
                  if (fieldErrors.slug) {
                    setFieldErrors((previous) => ({ ...previous, slug: undefined }));
                  }
                }}
                onKeyDown={handleEnter}
                disabled={busy}
                aria-invalid={Boolean(fieldErrors.slug)}
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
                  fieldErrors.slug ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.slug ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {fieldErrors.slug}
                </p>
              ) : null}
            </div>
          </div>
          <p className="mt-2 text-xs text-ink/60">
            Leave slug empty to generate it automatically. Bangla-only names get a
            safe fallback slug.
          </p>
          {formError ? (
            <p role="alert" className="mt-2 text-xs text-danger">
              {formError}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void createCategory()}
              disabled={busy}
              className="min-h-11 rounded-lg bg-ink px-4 text-sm font-medium text-paper disabled:opacity-50"
            >
              {busy ? "Adding…" : "Add category"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setFieldErrors({});
                setFormError(null);
              }}
              disabled={busy}
              className="min-h-11 rounded-lg border border-line px-4 text-sm disabled:opacity-40"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
