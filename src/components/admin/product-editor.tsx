"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useRef, useState } from "react";
import { ProductImage } from "@/components/product/product-image";
import { useToast } from "@/components/admin/toast-provider";
import type { AdminProduct } from "@/modules/catalog/service";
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

type PendingImage = {
  id: string;
  file: File;
  previewUrl: string;
  status: "pending" | "uploading" | "failed";
  progress: number;
  error: string | null;
};

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGES = 10;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function toMinor(value: string): number {
  return Math.round(Number(value) * 100);
}

function toTaka(minor: number): string {
  return (minor / 100).toFixed(2);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as
    | { detail?: string; title?: string }
    | null;
  return body?.detail ?? body?.title ?? "Request failed.";
}

function uploadImageRequest(
  productId: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<AdminProduct> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/v1/admin/products/${productId}/images`);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      type UploadResponse = {
        data?: { product?: AdminProduct };
        detail?: string;
        title?: string;
      };
      let body: UploadResponse | null = null;
      try {
        body = JSON.parse(xhr.responseText) as UploadResponse;
      } catch {
        body = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && body?.data?.product) {
        onProgress(100);
        resolve(body.data.product);
        return;
      }
      reject(
        new Error(
          body?.detail ?? body?.title ?? `Upload failed (HTTP ${xhr.status}).`,
        ),
      );
    };
    xhr.onerror = () => reject(new Error("Network error during upload."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    const form = new FormData();
    form.append("files", file);
    xhr.send(form);
  });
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
  const [product, setProduct] = useState(initialProduct);
  const [basicState, dispatch] = useReducer(
    basicStateReducer,
    initialProduct,
    createBasicState,
  );
  const [fieldErrors, setFieldErrors] = useState<BasicFieldErrors>({});
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newVariant, setNewVariant] = useState({
    sku: "",
    title: "Default",
    price: "",
    compareAt: "",
  });

  const objectUrlsRef = useRef<Map<string, string>>(new Map());
  const basic = basicState.draft;
  const basicDirty = !sameBasicFields(basicState.draft, basicState.saved);
  const dirty = basicDirty || pendingImages.length > 0;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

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
    }
    if (notice) setNotice(null);
  }

  function releasePendingUrl(id: string) {
    const url = objectUrlsRef.current.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      objectUrlsRef.current.delete(id);
    }
  }

  function removePendingImage(id: string) {
    releasePendingUrl(id);
    setPendingImages((previous) => previous.filter((item) => item.id !== id));
  }

  function handleFileSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    setError(null);
    setNotice(null);

    let slots = MAX_IMAGES - product.images.length - pendingImages.length;
    const accepted: PendingImage[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      if (slots <= 0) {
        rejected.push(`${file.name}: a product can have at most ${MAX_IMAGES} images.`);
        continue;
      }
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        rejected.push(`${file.name}: only JPEG, PNG, or WebP images are allowed.`);
        continue;
      }
      if (file.size === 0) {
        rejected.push(`${file.name}: the file is empty.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        rejected.push(`${file.name}: larger than 8 MB.`);
        continue;
      }
      const id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const previewUrl = URL.createObjectURL(file);
      objectUrlsRef.current.set(id, previewUrl);
      accepted.push({
        id,
        file,
        previewUrl,
        status: "pending",
        progress: 0,
        error: null,
      });
      slots -= 1;
    }

    if (accepted.length > 0) {
      setPendingImages((previous) => [...previous, ...accepted]);
    }
    if (rejected.length > 0) {
      setError(rejected.join(" "));
    } else if (accepted.length > 0) {
      setNotice(
        `${accepted.length} image${accepted.length === 1 ? "" : "s"} ready. Choose Save to upload.`,
      );
    }
  }

  async function uploadPendingImages(
    items: PendingImage[],
  ): Promise<{ uploaded: number; failed: number }> {
    let uploaded = 0;
    let failed = 0;

    for (const item of items) {
      setPendingImages((previous) =>
        previous.map((entry) =>
          entry.id === item.id
            ? { ...entry, status: "uploading", progress: 0, error: null }
            : entry,
        ),
      );
      try {
        const updated = await uploadImageRequest(product.id, item.file, (percent) => {
          setPendingImages((previous) =>
            previous.map((entry) =>
              entry.id === item.id ? { ...entry, progress: percent } : entry,
            ),
          );
        });
        uploaded += 1;
        releasePendingUrl(item.id);
        setPendingImages((previous) => previous.filter((entry) => entry.id !== item.id));
        applyServerProduct(updated, "upload");
      } catch (uploadError) {
        failed += 1;
        const message =
          uploadError instanceof Error ? uploadError.message : "Upload failed.";
        setPendingImages((previous) =>
          previous.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: "failed", progress: 0, error: message }
              : entry,
          ),
        );
      }
    }

    return { uploaded, failed };
  }

  async function save() {
    if (saving) return;
    setError(null);
    setNotice(null);

    const isBasicDirty = !sameBasicFields(basicState.draft, basicState.saved);
    if (isBasicDirty && !canManage) {
      setError("You do not have permission to edit product details.");
      return;
    }

    if (isBasicDirty) {
      const errors = validateBasicFields(basicState.draft);
      setFieldErrors(errors);
      const firstError = (Object.keys(errors) as Array<keyof BasicFields>)[0];
      if (firstError) {
        setError("Fix the highlighted fields before saving.");
        window.requestAnimationFrame(() => {
          document.getElementById(firstError)?.focus();
        });
        return;
      }
    } else {
      setFieldErrors({});
    }

    const imagesToUpload = pendingImages.filter((item) => item.status !== "uploading");
    if (!isBasicDirty && imagesToUpload.length === 0) return;

    setSaving(true);
    try {
      if (isBasicDirty) {
        const response = await fetch(`/api/v1/admin/products/${product.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildProductUpdatePayload(basicState.draft)),
        });
        if (!response.ok) {
          setError(await readError(response));
          return;
        }
        const body = (await response.json()) as {
          data?: { product?: AdminProduct };
        };
        if (!body.data?.product) {
          setError("Could not read the saved product.");
          return;
        }
        setProduct(body.data.product);
        dispatch({ type: "basic-saved", product: body.data.product });
        setFieldErrors({});
        setNotice(
          imagesToUpload.length === 0
            ? "Details saved."
            : "Details saved. Uploading images…",
        );
      }

      if (imagesToUpload.length > 0) {
        const result = await uploadPendingImages(imagesToUpload);
        if (result.failed > 0) {
          if (isBasicDirty) setNotice("Details saved.");
          setError(
            `${isBasicDirty ? "Details were saved, but " : ""}${result.failed} image${
              result.failed === 1 ? "" : "s"
            } failed to upload. Use Retry on the failed preview below.`,
          );
        } else if (isBasicDirty) {
          setNotice("Details and images saved.");
        } else {
          setNotice(
            result.uploaded === 1 ? "Image uploaded." : "Images uploaded.",
          );
        }
      }
    } catch {
      setError("Network error. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function retryPendingImage(item: PendingImage) {
    if (saving) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const result = await uploadPendingImages([item]);
      if (result.failed > 0) {
        setError(`Could not upload ${item.file.name}.`);
      } else {
        setNotice(`${item.file.name} uploaded.`);
      }
    } catch {
      setError("Network error during upload.");
    } finally {
      setSaving(false);
    }
  }

  function cancelChanges() {
    if (!dirty || saving) return;
    if (!window.confirm("Discard all unsaved changes?")) return;
    for (const url of objectUrlsRef.current.values()) URL.revokeObjectURL(url);
    objectUrlsRef.current.clear();
    setPendingImages([]);
    dispatch({ type: "discard" });
    setFieldErrors({});
    setError(null);
    setNotice(null);
  }

  async function publish() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/v1/admin/products/${product.id}/publish`, {
        method: "POST",
      });
      if (!response.ok) {
        const message = await readError(response);
        setError(message);
        toast.error(message);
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
    setSaving(true);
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
      await reload("variant");
    } catch {
      setError("Network error. Try again.");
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
  const failedCount = pendingImages.filter((item) => item.status === "failed").length;
  const canSave = (canManage && basicDirty) || (canUpload && pendingImages.length > 0);
  const saveDisabled = saving || !canSave;
  const cancelDisabled = saving || !dirty;

  let barStatus = "No unsaved changes";
  if (uploadingItem) {
    barStatus = `Uploading ${uploadingItem.file.name}… ${uploadingItem.progress}%`;
  } else if (saving) {
    barStatus = "Saving…";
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
    <div className="space-y-8 pb-28">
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

      <section className="rounded-xl border border-line bg-surface p-6">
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
            <div className="flex items-center gap-2">
              <input
                id="isFeatured"
                type="checkbox"
                checked={basic.isFeatured}
                onChange={(event) =>
                  updateField("isFeatured", event.target.checked)
                }
                disabled={basicDisabled}
              />
              <label htmlFor="isFeatured" className="text-sm">
                Featured
              </label>
            </div>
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

      <section className="rounded-xl border border-line bg-surface p-6">
        <h2 className="text-lg font-medium">Variants</h2>
        <p className="mt-1 text-xs text-ink/60">
          SKU is an internal code — customers don’t see it.
        </p>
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
            className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-5"
          >
            <input
              placeholder="SKU (optional)"
              aria-label="SKU (internal code)"
              value={newVariant.sku}
              onChange={(event) =>
                setNewVariant({ ...newVariant, sku: event.target.value })
              }
              disabled={saving}
              className="h-11 rounded-lg border border-line px-3 text-base"
            />
            <input
              required
              placeholder="Title"
              value={newVariant.title}
              onChange={(event) =>
                setNewVariant({ ...newVariant, title: event.target.value })
              }
              disabled={saving}
              className="h-11 rounded-lg border border-line px-3 text-base"
            />
            <input
              required
              type="number"
              min="1"
              step="0.01"
              placeholder="Price ৳"
              value={newVariant.price}
              onChange={(event) =>
                setNewVariant({ ...newVariant, price: event.target.value })
              }
              disabled={saving}
              className="h-11 rounded-lg border border-line px-3 text-base"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Compare ৳"
              value={newVariant.compareAt}
              onChange={(event) =>
                setNewVariant({ ...newVariant, compareAt: event.target.value })
              }
              disabled={saving}
              className="h-11 rounded-lg border border-line px-3 text-base"
            />
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 rounded-lg border border-line px-3 text-sm disabled:opacity-50"
            >
              Add variant
            </button>
          </form>
        ) : null}
      </section>

      <section className="rounded-xl border border-line bg-surface p-6">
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
              className="mt-1 block text-sm disabled:opacity-50"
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
                  disabled={saving}
                  onRemove={() => removePendingImage(item.id)}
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

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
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

function PendingImageCard({
  item,
  disabled,
  onRemove,
  onRetry,
}: {
  item: PendingImage;
  disabled: boolean;
  onRemove: () => void;
  onRetry: () => void;
}) {
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-sand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.previewUrl}
          alt={`Preview of ${item.file.name}`}
          className="h-full w-full object-cover"
        />
      </div>
      <p className="mt-3 break-all text-xs font-medium">{item.file.name}</p>
      <p className="text-xs text-ink/60">{formatBytes(item.file.size)}</p>
      {item.status === "uploading" ? (
        <div className="mt-2">
          <progress
            className="h-2 w-full"
            max={100}
            value={item.progress}
            aria-label={`Upload progress for ${item.file.name}`}
          />
          <p className="mt-1 text-xs text-ink/60">Uploading… {item.progress}%</p>
        </div>
      ) : item.status === "failed" ? (
        <p className="mt-2 text-xs text-danger" role="alert">
          Failed: {item.error ?? "Upload failed."}
        </p>
      ) : (
        <p className="mt-2 text-xs text-ink/60">Ready to upload</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {item.status === "failed" ? (
          <button
            type="button"
            onClick={onRetry}
            disabled={disabled}
            className="min-h-11 rounded-lg bg-ink px-3 text-xs text-paper disabled:opacity-40"
          >
            Retry
          </button>
        ) : null}
        <button
          type="button"
          onClick={onRemove}
          disabled={disabled || item.status === "uploading"}
          className="min-h-11 rounded-lg border border-danger/30 px-3 text-xs text-danger disabled:opacity-40"
        >
          Remove
        </button>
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

  async function save() {
    try {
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
          disabled={!canManage || disabled}
          className="mt-1 h-11 w-full rounded border border-line px-2 text-base"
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
          disabled={!canManage || disabled}
          className="mt-1 h-11 w-full rounded border border-line px-2 text-base"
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
          disabled={!canManage || disabled}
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
      </div>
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
