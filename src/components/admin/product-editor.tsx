"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState } from "react";
import { ProductImage } from "@/components/product/product-image";
import { useToast } from "@/components/admin/toast-provider";
import {
  fieldErrorSummary,
  readApiError,
  type ApiFieldErrors,
} from "@/lib/api-error";
import {
  MAX_COLOR_NAME_LENGTH,
  PRODUCT_COLOR_PALETTE,
  colorSwatchClass,
  normalizeColorName,
} from "@/lib/product-colors";
import type { AdminProduct } from "@/modules/catalog/service";
import {
  MAX_IMAGES,
  uploadProductImageFile,
  type PendingImage,
} from "./image-upload";
import { PendingImageCard } from "./pending-image-card";
import { usePendingImages } from "./use-pending-images";
import { useKeyboardOffset } from "./use-keyboard-offset";
import {
  basicStateReducer,
  buildProductUpdatePayload,
  createBasicState,
  sameBasicFields,
  validateBasicFields,
  type BasicFieldErrors,
  type BasicFields,
  type ServerReloadReason,
} from "./product-editor-state";

type Category = { id: string; name: string };

function toMinor(value: string): number {
  return Math.round(Number(value) * 100);
}

function toTaka(minor: number): string {
  return (minor / 100).toFixed(2);
}

async function readError(response: Response): Promise<string> {
  return (await readApiError(response)).message;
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
  const router = useRouter();
  const toast = useToast();
  const keyboardOffset = useKeyboardOffset();
  const [product, setProduct] = useState(initialProduct);
  const [basicState, dispatch] = useReducer(
    basicStateReducer,
    initialProduct,
    createBasicState,
  );
  const [fieldErrors, setFieldErrors] = useState<BasicFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadQueueActive, setUploadQueueActive] = useState(false);
  const uploadingIdsRef = useRef<Set<string>>(new Set());
  const [newVariant, setNewVariant] = useState({
    sku: "",
    color: "",
    title: "Default",
    price: "",
    compareAt: "",
  });
  const [newVariantErrors, setNewVariantErrors] = useState<{
    sku?: string;
    color?: string;
    title?: string;
    price?: string;
    compareAt?: string;
  }>({});
  const {
    pendingImages,
    addFiles,
    updatePending,
    removePending,
    clearPending,
  } = usePendingImages();

  const basic = basicState.draft;
  const basicDirty = !sameBasicFields(basicState.draft, basicState.saved);
  const dirty = basicDirty || pendingImages.length > 0;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const hasProcessingImages = product.images.some((image) => image.processing);

  useEffect(() => {
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    function handleDocumentClick(event: MouseEvent) {
      if (!dirtyRef.current) return;
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      const anchor =
        target instanceof Element
          ? (target.closest("a[href]") as HTMLAnchorElement | null)
          : null;
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href") ?? "";
      if (href.startsWith("#")) return;
      const confirmed = window.confirm(
        "You have unsaved changes. Leave this page without saving?",
      );
      if (!confirmed) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, []);

  useEffect(() => {
    if (!hasProcessingImages) return;
    let cancelled = false;
    const interval = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/v1/admin/products/${product.id}`, {
          cache: "no-store",
        });
        if (!response.ok) return;
        const body = (await response.json()) as {
          data?: { product?: AdminProduct };
        };
        if (!cancelled && body.data?.product) {
          setProduct(body.data.product);
          dispatch({
            type: "server-reload",
            product: body.data.product,
            reason: "image",
          });
        }
      } catch {
        // Keep showing the quick WebP; the next poll retries.
      }
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [hasProcessingImages, product.id]);

  function applyServerProduct(next: AdminProduct, reason: ServerReloadReason) {
    setProduct(next);
    dispatch({ type: "server-reload", product: next, reason });
  }

  async function reload(reason: ServerReloadReason) {
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}`);
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const body = (await response.json()) as {
        data?: { product?: AdminProduct };
      };
      if (body.data?.product) {
        applyServerProduct(body.data.product, reason);
      }
    } catch {
      setError("Network error. Try again.");
    }
  }

  function updateField<K extends keyof BasicFields>(field: K, value: BasicFields[K]) {
    dispatch({ type: "edit", field, value });
    if (fieldErrors[field]) {
      setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
      if (error) setError(null);
    }
    if (notice) setNotice(null);
  }

  function focusBasicField(field: keyof BasicFields) {
    const element = document.getElementById(field);
    element?.scrollIntoView({ block: "center", behavior: "smooth" });
    element?.focus({ preventScroll: true });
  }

  function showBasicErrors(errors: BasicFieldErrors, detail?: string): boolean {
    setFieldErrors(errors);
    const keys = (Object.keys(errors) as Array<keyof BasicFields>).filter(
      (key) => errors[key],
    );
    if (keys.length === 0) return false;
    const summary = fieldErrorSummary(errors);
    setError(summary);
    toast.error(detail ?? summary);
    window.requestAnimationFrame(() => focusBasicField(keys[0]!));
    return true;
  }

  function applyServerBasicErrors(parsed: { message: string; errors: ApiFieldErrors }) {
    const mapped: BasicFieldErrors = {};
    const unmapped: string[] = [];
    for (const [key, messages] of Object.entries(parsed.errors)) {
      if (key in basicState.draft) {
        mapped[key as keyof BasicFields] = messages[0] ?? "Invalid value.";
      } else {
        unmapped.push(...messages);
      }
    }
    if (Object.keys(mapped).length > 0) {
      showBasicErrors(mapped, parsed.message);
      if (unmapped.length > 0) {
        setError(`${fieldErrorSummary(mapped)} ${unmapped.join(" ")}`);
      }
    } else {
      setError(parsed.message);
      toast.error(parsed.message);
    }
  }

  function handleFileSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    setError(null);
    setNotice(null);
    const result = addFiles(files, product.images.length);
    if (result.rejected.length > 0) {
      const message = result.rejected.join(" ");
      setError(message);
      toast.error(message);
    } else if (result.accepted > 0) {
      setNotice(
        `${result.accepted} image${result.accepted === 1 ? "" : "s"} ready. Choose Save to upload.`,
      );
    }
  }

  async function uploadPendingImages(
    items: PendingImage[],
  ): Promise<{ uploaded: number; failed: number }> {
    let uploaded = 0;
    let failed = 0;

    for (const item of items) {
      updatePending(item.id, { status: "uploading", progress: 0, error: null });
      try {
        const updated = await uploadProductImageFile(product.id, item.file, {
          onProgress: (percent) => updatePending(item.id, { progress: percent }),
        });
        uploaded += 1;
        removePending(item.id);
        applyServerProduct(updated, "upload");
      } catch (uploadError) {
        failed += 1;
        const failedMessage =
          uploadError instanceof Error ? uploadError.message : "Upload failed.";
        updatePending(item.id, {
          status: "failed",
          progress: 0,
          error: failedMessage,
        });
      }
    }

    return { uploaded, failed };
  }

  async function runUploadQueue(items: PendingImage[]) {
    const queue = items.filter((item) => !uploadingIdsRef.current.has(item.id));
    if (queue.length === 0) return;

    for (const item of queue) uploadingIdsRef.current.add(item.id);
    setUploadQueueActive(true);
    try {
      const result = await uploadPendingImages(queue);
      if (result.failed > 0) {
        const message = `${result.failed} image${
          result.failed === 1 ? "" : "s"
        } failed to upload. Use Retry on the failed preview below.`;
        setError(message);
        toast.error(message);
      } else if (result.uploaded > 0) {
        const message = `${result.uploaded} image${
          result.uploaded === 1 ? "" : "s"
        } uploaded.`;
        setNotice(message);
        toast.success(message);
      }
    } finally {
      for (const item of queue) uploadingIdsRef.current.delete(item.id);
      setUploadQueueActive(false);
    }
  }

  async function save() {
    if (saving) return;
    setError(null);
    setNotice(null);

    const isBasicDirty = !sameBasicFields(basicState.draft, basicState.saved);
    if (isBasicDirty && !canManage) {
      const message = "You do not have permission to edit product details.";
      setError(message);
      toast.error(message);
      return;
    }

    if (isBasicDirty) {
      const errors = validateBasicFields(basicState.draft);
      setFieldErrors(errors);
      const firstError = (Object.keys(errors) as Array<keyof BasicFields>)[0];
      if (firstError) {
        showBasicErrors(errors);
        return;
      }
    } else {
      setFieldErrors({});
    }

    const imagesToStart = pendingImages.filter(
      (item) =>
        item.status !== "uploading" && !uploadingIdsRef.current.has(item.id),
    );
    if (!isBasicDirty && imagesToStart.length === 0) return;

    if (isBasicDirty) {
      setSaving(true);
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const response = await fetch(`/api/v1/admin/products/${product.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildProductUpdatePayload(basicState.draft)),
          signal: controller.signal,
        });
        if (!response.ok) {
          applyServerBasicErrors(await readApiError(response));
          return;
        }
        const body = (await response.json()) as {
          data?: { product?: AdminProduct };
        };
        if (!body.data?.product) {
          const message = "Could not read the saved product.";
          setError(message);
          toast.error(message);
          return;
        }
        setProduct(body.data.product);
        dispatch({ type: "basic-saved", product: body.data.product });
        setFieldErrors({});
        setNotice("Details saved.");
        toast.success("Details saved.");
      } catch (saveError) {
        const message =
          saveError instanceof DOMException && saveError.name === "AbortError"
            ? "Saving took too long. Check your connection and try again."
            : "Network error. Try again.";
        setError(message);
        toast.error(message);
        return;
      } finally {
        window.clearTimeout(timeout);
        setSaving(false);
      }
    }

    if (imagesToStart.length > 0) {
      void runUploadQueue(imagesToStart);
    }
  }

  async function retryPendingImage(item: PendingImage) {
    if (uploadingIdsRef.current.has(item.id)) return;
    setError(null);
    setNotice(null);
    await runUploadQueue([item]);
  }

  function cancelChanges() {
    if (!dirty || saving || uploadQueueActive || pendingImages.some((item) => item.status === "uploading")) {
      return;
    }
    if (!window.confirm("Discard all unsaved changes?")) return;
    clearPending();
    dispatch({ type: "discard" });
    setFieldErrors({});
    setError(null);
    setNotice(null);
  }

  async function publish() {
    if (
      saving ||
      basicDirty ||
      pendingImages.length > 0 ||
      uploadQueueActive
    ) {
      const message = "Save your changes before publishing.";
      setError(message);
      toast.error(message);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/publish`, {
        method: "POST",
      });
      if (!response.ok) {
        const parsed = await readApiError(response);
        setError(parsed.message);
        toast.error(parsed.message);
        return;
      }
      toast.success("Product published");
      router.push("/admin/products");
    } catch {
      const message = "Network error. Try again.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function archive() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/archive`, {
        method: "POST",
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      await reload("archive");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function addVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const color = normalizeColorName(newVariant.color);
    const rawTitle = newVariant.title.trim();
    let title = rawTitle || color;
    if (color && (!title || /^default$/i.test(title))) title = color;
    const priceValue = Number(newVariant.price);
    const priceMinor = Math.round(priceValue * 100);
    const compareValue = newVariant.compareAt.trim()
      ? Number(newVariant.compareAt)
      : null;
    const compareAtMinor = compareValue === null ? null : Math.round(compareValue * 100);
    const errors: {
      color?: string;
      title?: string;
      price?: string;
      compareAt?: string;
    } = {};
    if (color.length > MAX_COLOR_NAME_LENGTH) {
      errors.color = `Color name must be ${MAX_COLOR_NAME_LENGTH} characters or fewer.`;
    } else if (
      color &&
      product.variants.some(
        (variant) =>
          normalizeColorName(variant.options.color ?? "").toLowerCase() ===
          color.toLowerCase(),
      )
    ) {
      errors.color = "That color already exists on this product.";
    }
    if (!title) errors.title = "Enter a variant title.";
    if (!newVariant.price.trim() || !Number.isFinite(priceValue) || priceMinor <= 0) {
      errors.price = "Enter a valid price.";
    }
    if (compareAtMinor !== null && (!Number.isFinite(compareAtMinor) || compareAtMinor < priceMinor)) {
      errors.compareAt = "Compare-at price must be at least the price.";
    }
    const firstError = (Object.keys(errors) as Array<keyof typeof errors>)[0];
    if (firstError) {
      setNewVariantErrors(errors);
      const summary = fieldErrorSummary(errors);
      setError(summary);
      toast.error(summary);
      window.requestAnimationFrame(() => {
        document.getElementById(`new-variant-${firstError}`)?.focus();
      });
      return;
    }
    setNewVariantErrors({});
    setSaving(true);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/variants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: newVariant.sku,
          title,
          options: color ? { color } : {},
          priceMinor,
          compareAtPriceMinor: compareAtMinor,
          weightGrams: 0,
          isActive: true,
          sortOrder: product.variants.length,
        }),
      });
      if (!response.ok) {
        const parsed = await readApiError(response);
        const mapped: typeof newVariantErrors = {};
        for (const [key, messages] of Object.entries(parsed.errors)) {
          if (key === "sku") mapped.sku = messages[0];
          else if (key === "options") mapped.color = messages[0];
          else if (key === "title") mapped.title = messages[0];
          else if (key === "priceMinor") mapped.price = messages[0];
          else if (key === "compareAtPriceMinor") mapped.compareAt = messages[0];
        }
        const keys = Object.keys(mapped) as Array<keyof typeof mapped>;
        if (keys.length > 0) {
          setNewVariantErrors(mapped);
          setError(fieldErrorSummary(mapped));
          toast.error(parsed.message);
          window.requestAnimationFrame(() => {
            document.getElementById(`new-variant-${keys[0]}`)?.focus();
          });
        } else {
          setError(parsed.message);
          toast.error(parsed.message);
        }
        return;
      }
      setNewVariant({
        sku: "",
        color: "",
        title: "Default",
        price: "",
        compareAt: "",
      });
      setNewVariantErrors({});
      await reload("variant");
    } catch {
      setError("Network error. Try again.");
      toast.error("Network error. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function updateImage(
    imageId: string,
    values: { alt?: string; isPrimary?: boolean },
  ) {
    setError(null);
    setNotice(null);
    try {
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
      const body = (await response.json()) as {
        data?: { product?: AdminProduct };
      };
      if (body.data?.product) applyServerProduct(body.data.product, "image");
    } catch {
      setError("Network error. Try again.");
    }
  }

  async function moveImage(imageId: string, direction: -1 | 1) {
    const ids = product.images.map((image) => image.id);
    const index = ids.indexOf(imageId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];

    setError(null);
    setNotice(null);
    try {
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
      const body = (await response.json()) as {
        data?: { product?: AdminProduct };
      };
      if (body.data?.product) applyServerProduct(body.data.product, "image");
    } catch {
      setError("Network error. Try again.");
    }
  }

  async function deleteImage(imageId: string) {
    if (!window.confirm("Delete this image and all its R2 variants?")) return;
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/v1/admin/products/${product.id}/images/${imageId}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const body = (await response.json()) as {
        data?: { product?: AdminProduct };
      };
      if (body.data?.product) applyServerProduct(body.data.product, "image");
    } catch {
      setError("Network error. Try again.");
    }
  }

  const basicDisabled = !canManage || saving;
  const uploadingItem = pendingImages.find((item) => item.status === "uploading");
  const uploadingAny =
    uploadQueueActive || pendingImages.some((item) => item.status === "uploading");
  const failedCount = pendingImages.filter((item) => item.status === "failed").length;
  const uploadableCount = pendingImages.filter(
    (item) => item.status === "pending" || item.status === "failed",
  ).length;
  const canSave = (canManage && basicDirty) || (canUpload && uploadableCount > 0);
  const saveDisabled = saving || uploadQueueActive || !canSave;
  const cancelDisabled = saving || uploadingAny || !dirty;

  let barStatus = "No unsaved changes";
  if (saving) {
    barStatus = "Saving details…";
  } else if (uploadingItem) {
    barStatus = `Uploading ${uploadingItem.file.name}… ${uploadingItem.progress}%`;
  } else if (failedCount > 0) {
    barStatus = `${failedCount} image${failedCount === 1 ? "" : "s"} failed — retry below`;
  } else if (basicDirty && pendingImages.length > 0) {
    barStatus = "Unsaved details and images";
  } else if (basicDirty) {
    barStatus = "Unsaved changes";
  } else if (pendingImages.length > 0) {
    barStatus = `${pendingImages.length} image${
      pendingImages.length === 1 ? "" : "s"
    } ready to upload`;
  }

  return (
    <div className="space-y-6 pb-36 sm:space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/products" className="inline-flex min-h-11 items-center text-sm underline">
            ← Products
          </Link>
          <h1 className="mt-2 break-words font-display text-3xl sm:text-4xl">{product.name}</h1>
          <p className="mt-1 text-sm text-ink/60">
            {product.status} · {product.slug}
          </p>
        </div>
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={publish}
              disabled={saving || product.status === "ACTIVE"}
              className="min-h-11 rounded-lg bg-ink px-4 py-2 text-sm text-paper disabled:opacity-40"
            >
              Publish
            </button>
            <button
              type="button"
              onClick={archive}
              disabled={saving || product.status === "ARCHIVED"}
              className="min-h-11 rounded-lg border border-line px-4 py-2 text-sm disabled:opacity-40"
            >
              Archive
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {notice && !error ? (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success"
        >
          {notice}
        </p>
      ) : null}

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-lg font-medium">Basic details</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          noValidate
          className="mt-5 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="text-sm font-medium">
                Name
              </label>
              <input
                id="name"
                value={basic.name}
                onChange={(event) => updateField("name", event.target.value)}
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "name-error" : undefined}
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.name ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.name ? (
                <p id="name-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="slug" className="text-sm font-medium">
                Slug
              </label>
              <input
                id="slug"
                value={basic.slug}
                onChange={(event) => updateField("slug", event.target.value)}
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.slug)}
                aria-describedby={fieldErrors.slug ? "slug-error" : undefined}
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.slug ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.slug ? (
                <p id="slug-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.slug}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="categoryId" className="text-sm font-medium">
                Category
              </label>
              <select
                id="categoryId"
                value={basic.categoryId}
                onChange={(event) => updateField("categoryId", event.target.value)}
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.categoryId)}
                aria-describedby={
                  fieldErrors.categoryId ? "categoryId-error" : undefined
                }
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.categoryId ? "border-danger" : "border-line"
                }`}
              >
                <option value="">Choose a category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              {fieldErrors.categoryId ? (
                <p id="categoryId-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.categoryId}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="brand" className="text-sm font-medium">
                Brand
              </label>
              <input
                id="brand"
                value={basic.brand}
                onChange={(event) => updateField("brand", event.target.value)}
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.brand)}
                aria-describedby={fieldErrors.brand ? "brand-error" : undefined}
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.brand ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.brand ? (
                <p id="brand-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.brand}
                </p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="shortDescription" className="text-sm font-medium">
                Short description
              </label>
              <input
                id="shortDescription"
                value={basic.shortDescription}
                onChange={(event) =>
                  updateField("shortDescription", event.target.value)
                }
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.shortDescription)}
                aria-describedby={
                  fieldErrors.shortDescription
                    ? "shortDescription-error"
                    : undefined
                }
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.shortDescription ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.shortDescription ? (
                <p id="shortDescription-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.shortDescription}
                </p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="description" className="text-sm font-medium">
                Description
              </label>
              <textarea
                id="description"
                rows={5}
                value={basic.description}
                onChange={(event) => updateField("description", event.target.value)}
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.description)}
                aria-describedby={
                  fieldErrors.description ? "description-error" : undefined
                }
                className={`mt-1 w-full rounded-lg border bg-surface p-3 text-base disabled:opacity-60 ${
                  fieldErrors.description ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.description ? (
                <p id="description-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.description}
                </p>
              ) : null}
            </div>
            <label
              htmlFor="isFeatured"
              className="flex min-h-11 cursor-pointer items-center gap-2 self-end text-sm"
            >
              <input
                id="isFeatured"
                type="checkbox"
                checked={basic.isFeatured}
                onChange={(event) =>
                  updateField("isFeatured", event.target.checked)
                }
                disabled={basicDisabled}
                className="h-5 w-5 accent-ink"
              />
              Featured
            </label>
            <div>
              <label htmlFor="seoTitle" className="text-sm font-medium">
                SEO title
              </label>
              <input
                id="seoTitle"
                value={basic.seoTitle}
                onChange={(event) => updateField("seoTitle", event.target.value)}
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.seoTitle)}
                aria-describedby={
                  fieldErrors.seoTitle ? "seoTitle-error" : undefined
                }
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.seoTitle ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.seoTitle ? (
                <p id="seoTitle-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.seoTitle}
                </p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="seoDescription" className="text-sm font-medium">
                SEO description
              </label>
              <input
                id="seoDescription"
                value={basic.seoDescription}
                onChange={(event) =>
                  updateField("seoDescription", event.target.value)
                }
                disabled={basicDisabled}
                aria-invalid={Boolean(fieldErrors.seoDescription)}
                aria-describedby={
                  fieldErrors.seoDescription ? "seoDescription-error" : undefined
                }
                className={`mt-1 h-11 w-full rounded-lg border bg-surface px-3 text-base disabled:opacity-60 ${
                  fieldErrors.seoDescription ? "border-danger" : "border-line"
                }`}
              />
              {fieldErrors.seoDescription ? (
                <p id="seoDescription-error" className="mt-1 text-xs text-danger">
                  {fieldErrors.seoDescription}
                </p>
              ) : null}
            </div>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-lg font-medium">Variants</h2>
        <p className="mt-1 text-xs text-ink/60">
          Color is shown to customers. SKU is an internal code — customers don’t see it.
        </p>
        <datalist id="product-color-presets">
          {PRODUCT_COLOR_PALETTE.map((color) => (
            <option key={color.name} value={color.name} />
          ))}
        </datalist>
        <div className="mt-4 space-y-3">
          {product.variants.map((variant) => (
            <VariantRow
              key={variant.id}
              productId={product.id}
              variant={variant}
              canManage={canManage}
              disabled={saving}
              onChanged={() => reload("variant")}
              onError={setError}
            />
          ))}
        </div>
        {canManage ? (
          <form
            onSubmit={addVariant}
            noValidate
            className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
          >
            <div>
              <input
                id="new-variant-sku"
                placeholder="SKU (optional)"
                aria-label="SKU (internal code)"
                value={newVariant.sku}
                onChange={(event) => {
                  setNewVariant({ ...newVariant, sku: event.target.value });
                  if (newVariantErrors.sku) {
                    setNewVariantErrors((previous) => ({ ...previous, sku: undefined }));
                  }
                }}
                disabled={saving}
                aria-invalid={Boolean(newVariantErrors.sku)}
                className={`h-11 w-full rounded-lg border px-3 text-base ${
                  newVariantErrors.sku ? "border-danger" : "border-line"
                }`}
              />
              {newVariantErrors.sku ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {newVariantErrors.sku}
                </p>
              ) : null}
            </div>
            <div>
              <input
                id="new-variant-color"
                list="product-color-presets"
                autoComplete="off"
                maxLength={MAX_COLOR_NAME_LENGTH}
                placeholder="Color (optional)"
                aria-label="Color (optional)"
                value={newVariant.color}
                onChange={(event) => {
                  setNewVariant({ ...newVariant, color: event.target.value });
                  if (newVariantErrors.color) {
                    setNewVariantErrors((previous) => ({ ...previous, color: undefined }));
                  }
                }}
                disabled={saving}
                aria-invalid={Boolean(newVariantErrors.color)}
                className={`h-11 w-full rounded-lg border px-3 text-base ${
                  newVariantErrors.color ? "border-danger" : "border-line"
                }`}
              />
              {newVariantErrors.color ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {newVariantErrors.color}
                </p>
              ) : null}
            </div>
            <div>
              <input
                id="new-variant-title"
                placeholder="Title"
                value={newVariant.title}
                onChange={(event) => {
                  setNewVariant({ ...newVariant, title: event.target.value });
                  if (newVariantErrors.title) {
                    setNewVariantErrors((previous) => ({ ...previous, title: undefined }));
                  }
                }}
                disabled={saving}
                aria-invalid={Boolean(newVariantErrors.title)}
                className={`h-11 w-full rounded-lg border px-3 text-base ${
                  newVariantErrors.title ? "border-danger" : "border-line"
                }`}
              />
              {newVariantErrors.title ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {newVariantErrors.title}
                </p>
              ) : null}
            </div>
            <div>
              <input
                id="new-variant-price"
                type="number"
                min="1"
                step="0.01"
                placeholder="Price ৳"
                value={newVariant.price}
                onChange={(event) => {
                  setNewVariant({ ...newVariant, price: event.target.value });
                  if (newVariantErrors.price) {
                    setNewVariantErrors((previous) => ({ ...previous, price: undefined }));
                  }
                }}
                disabled={saving}
                aria-invalid={Boolean(newVariantErrors.price)}
                className={`h-11 w-full rounded-lg border px-3 text-base ${
                  newVariantErrors.price ? "border-danger" : "border-line"
                }`}
              />
              {newVariantErrors.price ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {newVariantErrors.price}
                </p>
              ) : null}
            </div>
            <div>
              <input
                id="new-variant-compareAt"
                type="number"
                min="0"
                step="0.01"
                placeholder="Compare ৳"
                value={newVariant.compareAt}
                onChange={(event) => {
                  setNewVariant({ ...newVariant, compareAt: event.target.value });
                  if (newVariantErrors.compareAt) {
                    setNewVariantErrors((previous) => ({
                      ...previous,
                      compareAt: undefined,
                    }));
                  }
                }}
                disabled={saving}
                aria-invalid={Boolean(newVariantErrors.compareAt)}
                className={`h-11 w-full rounded-lg border px-3 text-base ${
                  newVariantErrors.compareAt ? "border-danger" : "border-line"
                }`}
              />
              {newVariantErrors.compareAt ? (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {newVariantErrors.compareAt}
                </p>
              ) : null}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 self-start rounded-lg border border-line px-3 text-sm disabled:opacity-50 sm:self-auto"
            >
              Add variant
            </button>
          </form>
        ) : null}
      </section>

      <section className="rounded-xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-medium">Images</h2>
          <p className="text-xs text-ink/60">
            {product.images.length + pendingImages.length} of {MAX_IMAGES} images
          </p>
        </div>
        <p className="mt-1 text-xs text-ink/60">
          JPEG, PNG, or WebP. Max 10 images, 8 MB each. Previews appear instantly;
          images upload when you choose Save.
        </p>
        {canUpload ? (
          <div className="mt-4">
            <label htmlFor="product-images" className="text-sm font-medium">
              Add images
            </label>
            <input
              id="product-images"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileSelection}
              disabled={!canUpload || saving}
              className="mt-1 block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-line file:bg-surface file:px-4 file:text-sm file:font-medium disabled:opacity-50"
            />
          </div>
        ) : null}

        {pendingImages.length > 0 ? (
          <div className="mt-5">
            <h3 className="text-sm font-medium">Pending uploads</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pendingImages.map((item) => (
                <PendingImageCard
                  key={item.id}
                  item={item}
                  disabled={saving || uploadingAny}
                  onRemove={() => removePending(item.id)}
                  onRetry={() => void retryPendingImage(item)}
                />
              ))}
            </div>
          </div>
        ) : null}

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {product.images.map((image) => (
            <ImageCard
              key={image.id}
              image={image}
              canUpload={canUpload}
              canDelete={canDeleteImages}
              disabled={saving}
              onUpdate={updateImage}
              onMove={moveImage}
              onDelete={deleteImage}
            />
          ))}
        </div>
      </section>

      <div
        style={keyboardOffset > 0 ? { bottom: keyboardOffset } : undefined}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur"
      >
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p
            aria-live="polite"
            className={`text-sm ${
              failedCount > 0 ? "text-danger" : "text-ink/70"
            }`}
          >
            {barStatus}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={cancelChanges}
              disabled={cancelDisabled}
              className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm disabled:opacity-40 sm:flex-none"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saveDisabled}
              className="min-h-11 flex-1 rounded-lg bg-ink px-5 text-sm font-medium text-paper disabled:opacity-40 sm:flex-none"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function VariantRow({
  productId,
  variant,
  canManage,
  disabled,
  onChanged,
  onError,
}: {
  productId: string;
  variant: AdminProduct["variants"][number];
  canManage: boolean;
  disabled: boolean;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [price, setPrice] = useState(toTaka(variant.priceMinor));
  const [compareAt, setCompareAt] = useState(
    variant.compareAtPriceMinor === null ? "" : toTaka(variant.compareAtPriceMinor),
  );
  const [active, setActive] = useState(variant.isActive);
  const [color, setColor] = useState(
    normalizeColorName(variant.options.color ?? ""),
  );
  const [fieldErrors, setFieldErrors] = useState<{
    price?: string;
    compareAt?: string;
    color?: string;
  }>({});

  async function save() {
    const priceValue = Number(price);
    const priceMinor = toMinor(price);
    const compareMinor = compareAt ? toMinor(compareAt) : null;
    const nextColor = normalizeColorName(color);
    const oldColor = normalizeColorName(variant.options.color ?? "");
    const colorChanged = nextColor !== oldColor;
    const errors: { price?: string; compareAt?: string; color?: string } = {};
    if (nextColor.length > MAX_COLOR_NAME_LENGTH) {
      errors.color = `Color name must be ${MAX_COLOR_NAME_LENGTH} characters or fewer.`;
    }
    if (!price.trim() || !Number.isFinite(priceValue) || priceMinor < 0) {
      errors.price = "Enter a valid price.";
    }
    if (compareMinor !== null && (!Number.isFinite(compareMinor) || compareMinor < priceMinor)) {
      errors.compareAt = "Compare-at price must be at least the price.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      onError(fieldErrorSummary(errors));
      const first = errors.price ? "price" : errors.compareAt ? "compareAt" : "color";
      window.requestAnimationFrame(() => {
        document.getElementById(`variant-${variant.id}-${first}`)?.focus();
      });
      return;
    }
    setFieldErrors({});
    try {
      const nextOptions = { ...variant.options };
      if (nextColor) {
        nextOptions.color = nextColor;
      } else {
        delete nextOptions.color;
      }
      const nextTitle = colorChanged
        ? nextColor ||
          (variant.title === oldColor || /^default$/i.test(variant.title)
            ? "Default"
            : variant.title)
        : variant.title;
      const response = await fetch(
        `/api/v1/admin/products/${productId}/variants/${variant.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            priceMinor,
            compareAtPriceMinor: compareMinor,
            isActive: active,
            ...(colorChanged ? { title: nextTitle, options: nextOptions } : {}),
          }),
        },
      );
      if (!response.ok) {
        const parsed = await readApiError(response);
        const mapped: { price?: string; compareAt?: string; color?: string } = {};
        for (const [key, messages] of Object.entries(parsed.errors)) {
          if (key === "priceMinor") mapped.price = messages[0];
          if (key === "compareAtPriceMinor") mapped.compareAt = messages[0];
          if (key === "options" || key.startsWith("options.") || key === "title") {
            mapped.color = messages[0];
          }
        }
        if (Object.keys(mapped).length > 0) {
          setFieldErrors(mapped);
          onError(fieldErrorSummary(mapped));
          const first = mapped.price ? "price" : mapped.compareAt ? "compareAt" : "color";
          window.requestAnimationFrame(() => {
            document.getElementById(`variant-${variant.id}-${first}`)?.focus();
          });
        } else {
          onError(parsed.message);
        }
        return;
      }
      await onChanged();
    } catch {
      onError("Network error. Try again.");
    }
  }

  async function remove() {
    if (!window.confirm(`Delete variant ${variant.sku}?`)) return;
    try {
      const response = await fetch(
        `/api/v1/admin/products/${productId}/variants/${variant.id}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        onError(await readError(response));
        return;
      }
      await onChanged();
    } catch {
      onError("Network error. Try again.");
    }
  }

  return (
    <div className="grid grid-cols-1 items-start gap-3 rounded-lg border border-line p-3 text-sm sm:grid-cols-2 lg:grid-cols-6">
      <div>
        <p className="font-medium">{variant.sku}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink/60">
          {color ? (
            <span
              aria-hidden="true"
              className={`h-3.5 w-3.5 shrink-0 rounded-full border border-ink/20 ${colorSwatchClass(color)}`}
            />
          ) : null}
          <span>{variant.title}</span>
        </p>
        <label
          htmlFor={`variant-${variant.id}-color`}
          className="mt-2 block text-xs text-ink/60"
        >
          Color (optional)
        </label>
        <input
          id={`variant-${variant.id}-color`}
          list="product-color-presets"
          autoComplete="off"
          maxLength={MAX_COLOR_NAME_LENGTH}
          placeholder="e.g. Black"
          value={color}
          onChange={(event) => {
            setColor(event.target.value);
            if (fieldErrors.color) {
              setFieldErrors((previous) => ({ ...previous, color: undefined }));
            }
          }}
          disabled={!canManage || disabled}
          aria-invalid={Boolean(fieldErrors.color)}
          className={`mt-1 h-11 w-full rounded border px-2 text-base disabled:opacity-60 ${
            fieldErrors.color ? "border-danger" : "border-line"
          }`}
        />
        {fieldErrors.color ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {fieldErrors.color}
          </p>
        ) : null}
      </div>
      <div>
        <p className="text-xs text-ink/60">Price ৳</p>
        <input
          id={`variant-${variant.id}-price`}
          type="number"
          min="0"
          step="0.01"
          value={price}
          onChange={(event) => {
            setPrice(event.target.value);
            if (fieldErrors.price) setFieldErrors((previous) => ({ ...previous, price: undefined }));
          }}
          disabled={!canManage || disabled}
          aria-invalid={Boolean(fieldErrors.price)}
          className={`mt-1 h-11 w-full rounded border px-2 text-base ${
            fieldErrors.price ? "border-danger" : "border-line"
          }`}
        />
        {fieldErrors.price ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {fieldErrors.price}
          </p>
        ) : null}
      </div>
      <div>
        <p className="text-xs text-ink/60">Compare ৳</p>
        <input
          id={`variant-${variant.id}-compareAt`}
          type="number"
          min="0"
          step="0.01"
          value={compareAt}
          onChange={(event) => {
            setCompareAt(event.target.value);
            if (fieldErrors.compareAt) {
              setFieldErrors((previous) => ({ ...previous, compareAt: undefined }));
            }
          }}
          disabled={!canManage || disabled}
          aria-invalid={Boolean(fieldErrors.compareAt)}
          className={`mt-1 h-11 w-full rounded border px-2 text-base ${
            fieldErrors.compareAt ? "border-danger" : "border-line"
          }`}
        />
        {fieldErrors.compareAt ? (
          <p role="alert" className="mt-1 text-xs text-danger">
            {fieldErrors.compareAt}
          </p>
        ) : null}
      </div>
      <div>
        <p className="text-xs text-ink/60">Stock</p>
        <p className="mt-2">{variant.available} available</p>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
          disabled={!canManage || disabled}
          className="h-5 w-5 accent-ink"
        />
        Active
      </label>
      {canManage ? (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void save()}
            disabled={disabled}
            className="min-h-11 rounded border border-line px-3 py-1.5 disabled:opacity-50"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            disabled={disabled}
            className="min-h-11 rounded border border-danger/30 px-3 py-1.5 text-danger disabled:opacity-50"
          >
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
  disabled,
  onUpdate,
  onMove,
  onDelete,
}: {
  image: AdminProduct["images"][number];
  canUpload: boolean;
  canDelete: boolean;
  disabled: boolean;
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
        {image.processing ? (
          <span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2 py-1 text-[11px] font-medium text-paper">
            Processing…
          </span>
        ) : null}
      </div>
      {image.processing ? (
        <p role="status" className="mt-2 text-xs text-ink/60">
          Showing the quick WebP while larger sizes and AVIF finish in the background.
        </p>
      ) : null}
      <input
        value={alt}
        onChange={(event) => setAlt(event.target.value)}
        placeholder="Alt text"
        className="mt-3 h-11 w-full rounded border border-line px-2 text-base"
        disabled={!canUpload || disabled}
      />
      <div className="mt-2 flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => void onUpdate(image.id, { alt })}
          disabled={!canUpload || disabled}
          className="min-h-11 rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          Save alt
        </button>
        <button
          type="button"
          onClick={() => void onUpdate(image.id, { isPrimary: true })}
          disabled={!canUpload || disabled || image.isPrimary}
          className="min-h-11 rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          {image.isPrimary ? "Primary" : "Set primary"}
        </button>
        <button
          type="button"
          onClick={() => void onMove(image.id, -1)}
          disabled={!canUpload || disabled}
          className="min-h-11 rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={() => void onMove(image.id, 1)}
          disabled={!canUpload || disabled}
          className="min-h-11 rounded border border-line px-2 py-1 disabled:opacity-40"
        >
          ↓
        </button>
        <button
          type="button"
          onClick={() => void onDelete(image.id)}
          disabled={!canDelete || disabled}
          className="min-h-11 rounded border border-danger/30 px-2 py-1 text-danger disabled:opacity-40"
        >
          Delete
        </button>
      </div>
    </div>
  );
}
