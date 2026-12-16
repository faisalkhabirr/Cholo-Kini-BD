"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useToast } from "@/components/admin/toast-provider";
import {
  fieldErrorSummary,
  readApiError,
  type ApiFieldErrors,
} from "@/lib/api-error";
import { fetchWithTimeout, RequestTimeoutError } from "@/lib/fetch-timeout";
import {
  MAX_IMAGES,
  uploadProductImageFile,
  type PendingImage,
} from "./image-upload";
import { PendingImageCard } from "./pending-image-card";
import { usePendingImages } from "./use-pending-images";
import { useKeyboardOffset } from "./use-keyboard-offset";

type Category = { id: string; name: string };

type ListingField = "photos" | "name" | "price" | "categoryId" | "description" | "stockQty";
type FieldErrors = Partial<Record<ListingField, string>>;

const FIELD_IDS: Record<ListingField, string> = {
  photos: "new-product-photos",
  name: "listing-name",
  price: "listing-price",
  categoryId: "listing-category",
  description: "listing-description",
  stockQty: "listing-stock-qty",
};

const SERVER_FIELD_MAP: Record<string, ListingField> = {
  name: "name",
  categoryId: "categoryId",
  description: "description",
  price: "price",
  priceMinor: "price",
  "variants.0.priceMinor": "price",
  "availability.stockQty": "stockQty",
  "availability.inStock": "stockQty",
  stockQty: "stockQty",
  photos: "photos",
};

function mapListingServerErrors(errors: ApiFieldErrors): FieldErrors {
  const mapped: FieldErrors = {};
  for (const [key, messages] of Object.entries(errors)) {
    const field = SERVER_FIELD_MAP[key];
    if (field && !mapped[field]) {
      mapped[field] = messages[0] ?? "Invalid value.";
    }
  }
  return mapped;
}

export function ProductCreateForm({
  categories,
  canUpload,
}: {
  categories: Category[];
  canUpload: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const keyboardOffset = useKeyboardOffset();
  const {
    pendingImages,
    addFiles,
    updatePending,
    removePending,
    makeCover,
  } = usePendingImages();

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [description, setDescription] = useState("");
  const [inStock, setInStock] = useState(false);
  const [stockQty, setStockQty] = useState("1");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingAction, setPendingAction] = useState<"publish" | "draft" | null>(null);
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [dragging, setDragging] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const pendingUpload = pendingImages.find((item) => item.status === "uploading");
  const totalPhotos = uploadedCount + pendingImages.length;
  const locked = Boolean(createdProductId);
  const formLocked = submitting || locked;
  const actionsDisabled = submitting || Boolean(pendingUpload);

  function clearFieldError(field: ListingField) {
    setFieldErrors((previous) => {
      if (!previous[field]) return previous;
      return { ...previous, [field]: undefined };
    });
    if (notice) setNotice(null);
  }

  function showErrors(errors: FieldErrors) {
    setFieldErrors(errors);
    const keys = Object.keys(errors).filter(
      (key) => errors[key as ListingField],
    ) as ListingField[];
    if (keys.length === 0) {
      setError(null);
      return;
    }
    setError(fieldErrorSummary(errors));
    const first = keys[0]!;
    window.requestAnimationFrame(() => {
      const element = document.getElementById(FIELD_IDS[first]);
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
      element?.focus({ preventScroll: true });
    });
  }

  function validate(action: "publish" | "draft"): {
    errors: FieldErrors;
    priceMinor: number;
    stockQtyValue: number;
  } {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    const priceValue = Number(price);
    const priceMinor = Math.round(priceValue * 100);
    if (!trimmedName) errors.name = "Enter a product title.";
    if (!categoryId) errors.categoryId = "Choose a category.";
    if (!price.trim() || !Number.isFinite(priceValue) || priceMinor <= 0) {
      errors.price = "Enter a valid price in taka.";
    }
    if (description.length > 20_000) {
      errors.description = "Description must be 20,000 characters or fewer.";
    }
    const stockValue = inStock ? Number(stockQty) : 0;
    if (inStock && (!Number.isInteger(stockValue) || stockValue < 1 || stockValue > 1_000_000)) {
      errors.stockQty = "Enter at least 1 unit in stock.";
    }
    if (action === "publish" && uploadedCount === 0 && pendingImages.length === 0) {
      errors.photos = "Add at least one photo to publish.";
    }
    return { errors, priceMinor, stockQtyValue: stockValue };
  }

  function applyServerError(parsed: { message: string; errors: ApiFieldErrors }) {
    const mapped = mapListingServerErrors(parsed.errors);
    if (Object.keys(mapped).length > 0) {
      showErrors(mapped);
    } else {
      setError(parsed.message);
    }
    toast.error(parsed.message);
  }

  function handleFiles(files: File[]) {
    if (submitting || files.length === 0) return;
    setError(null);
    setNotice(null);
    const result = addFiles(files, uploadedCount);
    if (result.rejected.length > 0) {
      const errors: FieldErrors = { photos: result.rejected.join(" ") };
      showErrors(errors);
    } else if (result.accepted > 0) {
      setFieldErrors((previous) => ({ ...previous, photos: undefined }));
      setNotice(
        `${result.accepted} photo${result.accepted === 1 ? "" : "s"} ready. First photo is the cover.`,
      );
    }
  }

  async function uploadOneImage(productId: string, item: PendingImage): Promise<boolean> {
    updatePending(item.id, { status: "uploading", progress: 0, error: null });
    try {
      await uploadProductImageFile(productId, item.file, {
        onProgress: (percent) => updatePending(item.id, { progress: percent }),
      });
      removePending(item.id);
      setUploadedCount((count) => count + 1);
      return true;
    } catch (uploadError) {
      updatePending(item.id, {
        status: "failed",
        progress: 0,
        error: uploadError instanceof Error ? uploadError.message : "Upload failed.",
      });
      return false;
    }
  }

  async function retryImage(item: PendingImage) {
    if (!createdProductId || submitting) return;
    setError(null);
    setNotice(null);
    const ok = await uploadOneImage(createdProductId, item);
    if (ok) {
      toast.success(`${item.file.name} uploaded.`);
    } else {
      toast.error(`Could not upload ${item.file.name}. Use Retry again.`);
    }
  }

  async function submit(action: "publish" | "draft") {
    if (submitting) return;
    setError(null);
    setNotice(null);
    const { errors, priceMinor, stockQtyValue } = validate(action);
    showErrors(errors);
    if (Object.keys(errors).some((key) => errors[key as ListingField])) return;

    setSubmitting(true);
    setPendingAction(action);
    let productId = createdProductId;
    try {
      if (!productId) {
        const response = await fetchWithTimeout(
          "/api/v1/admin/products",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: name.trim(),
              categoryId,
              description: description.trim() ? description : undefined,
              availability: {
                inStock,
                stockQty: inStock ? stockQtyValue : 0,
              },
              variants: [
                {
                  title: "Default",
                  options: {},
                  priceMinor,
                  weightGrams: 0,
                  isActive: true,
                  sortOrder: 0,
                },
              ],
            }),
          },
          20_000,
        );
        if (!response.ok) {
          applyServerError(await readApiError(response));
          return;
        }
        const body = (await response.json()) as {
          data?: { product?: { id: string } };
        };
        if (!body.data?.product) {
          const message = "Could not read the created product.";
          setError(message);
          toast.error(message);
          return;
        }
        productId = body.data.product.id;
        setCreatedProductId(productId);
        setNotice("Draft created. Uploading photos…");
      }

      let failed = 0;
      for (const item of pendingImages) {
        const ok = await uploadOneImage(productId, item);
        if (!ok) failed += 1;
      }
      if (failed > 0) {
        const message = `Draft saved, but ${failed} photo${
          failed === 1 ? "" : "s"
        } failed to upload. Retry the failed photo or submit again.`;
        setError(message);
        toast.error(message);
        return;
      }

      if (action === "publish") {
        const response = await fetchWithTimeout(
          `/api/v1/admin/products/${productId}/publish`,
          { method: "POST" },
          20_000,
        );
        if (!response.ok) {
          applyServerError(await readApiError(response));
          return;
        }
        toast.success("Product published");
        router.push("/admin/products");
      } else {
        toast.success("Draft saved");
        router.push("/admin/products");
      }
    } catch (submitError) {
      const message =
        submitError instanceof RequestTimeoutError
          ? submitError.message
          : "Network error. Try again.";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
      setPendingAction(null);
    }
  }

  const inputClass = (field: ListingField) =>
    `mt-1.5 h-11 w-full rounded-lg border bg-surface px-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
      fieldErrors[field] ? "border-danger" : "border-line"
    }`;

  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        void submit("draft");
      }}
      noValidate
      className="mt-6 pb-36"
    >
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success"
        >
          {notice}
        </p>
      ) : null}

      <section className="mt-5 rounded-xl border border-line bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-lg font-medium">Photos</h2>
            <p className="mt-1 text-sm text-ink/60">
              First photo is the cover. Add up to {MAX_IMAGES} photos (JPEG, PNG, or
              WebP, max 8 MB each).
            </p>
          </div>
          <p className="text-xs text-ink/60">
            {totalPhotos} of {MAX_IMAGES}
          </p>
        </div>
        {canUpload ? (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              handleFiles(Array.from(event.dataTransfer.files));
            }}
            className={`mt-4 rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
              dragging ? "border-accent bg-sand/30" : "border-line bg-paper/50"
            }`}
          >
            <label
              htmlFor="new-product-photos"
              className="relative inline-flex min-h-12 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface px-5 text-sm font-medium focus-within:ring-2 focus-within:ring-accent/40"
            >
              <input
                id="new-product-photos"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  handleFiles(files);
                }}
                disabled={submitting || !canUpload}
                aria-invalid={Boolean(fieldErrors.photos)}
                aria-describedby={fieldErrors.photos ? "photos-error" : undefined}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              />
              <span>Add photos</span>
            </label>
            <p className="mt-2 text-xs text-ink/60">
              Tap to choose multiple photos, or drag and drop here on desktop.
            </p>
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-line bg-paper p-3 text-sm text-ink/60">
            You do not have permission to upload product photos.
          </p>
        )}
        {fieldErrors.photos ? (
          <p id="photos-error" role="alert" className="mt-2 text-xs text-danger">
            {fieldErrors.photos}
          </p>
        ) : null}

        {pendingImages.length > 0 ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pendingImages.map((item, index) => (
              <PendingImageCard
                key={item.id}
                item={item}
                isCover={index === 0}
                disabled={submitting || Boolean(pendingUpload)}
                onRemove={() => removePending(item.id)}
                onRetry={createdProductId ? () => void retryImage(item) : undefined}
                onMakeCover={() => makeCover(item.id)}
              />
            ))}
          </div>
        ) : null}
      </section>

      <section className="mt-5 rounded-xl border border-line bg-surface p-4 sm:p-6">
        <h2 className="text-lg font-medium">Item details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="listing-name" className="text-sm font-medium">
              Title
            </label>
            <input
              id="listing-name"
              required
              maxLength={200}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clearFieldError("name");
              }}
              disabled={formLocked}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? "listing-name-error" : undefined}
              className={inputClass("name")}
            />
            {fieldErrors.name ? (
              <p id="listing-name-error" role="alert" className="mt-1 text-xs text-danger">
                {fieldErrors.name}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor="listing-price" className="text-sm font-medium">
              Price (৳)
            </label>
            <input
              id="listing-price"
              inputMode="decimal"
              value={price}
              onChange={(event) => {
                setPrice(event.target.value);
                clearFieldError("price");
              }}
              disabled={formLocked}
              placeholder="e.g. 650"
              aria-invalid={Boolean(fieldErrors.price)}
              aria-describedby={fieldErrors.price ? "listing-price-error" : undefined}
              className={inputClass("price")}
            />
            {fieldErrors.price ? (
              <p id="listing-price-error" role="alert" className="mt-1 text-xs text-danger">
                {fieldErrors.price}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor="listing-category" className="text-sm font-medium">
              Category
            </label>
            <select
              id="listing-category"
              value={categoryId}
              onChange={(event) => {
                setCategoryId(event.target.value);
                clearFieldError("categoryId");
              }}
              disabled={formLocked}
              aria-invalid={Boolean(fieldErrors.categoryId)}
              aria-describedby={
                fieldErrors.categoryId ? "listing-category-error" : undefined
              }
              className={inputClass("categoryId")}
            >
              <option value="">Choose a category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            {fieldErrors.categoryId ? (
              <p id="listing-category-error" role="alert" className="mt-1 text-xs text-danger">
                {fieldErrors.categoryId}
              </p>
            ) : null}
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="listing-description" className="text-sm font-medium">
              Description <span className="font-normal text-ink/60">(optional)</span>
            </label>
            <textarea
              id="listing-description"
              rows={4}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                clearFieldError("description");
              }}
              disabled={formLocked}
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={
                fieldErrors.description ? "listing-description-error" : undefined
              }
              className={`mt-1.5 w-full rounded-lg border bg-surface p-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
                fieldErrors.description ? "border-danger" : "border-line"
              }`}
            />
            {fieldErrors.description ? (
              <p id="listing-description-error" role="alert" className="mt-1 text-xs text-danger">
                {fieldErrors.description}
              </p>
            ) : null}
          </div>
        </div>
        <p className="mt-3 text-xs text-ink/60">
          Brand, SEO fields and extra variants can be added on the edit page after
          creating.
        </p>
      </section>

      <section className="mt-5 rounded-xl border border-line bg-surface p-4 sm:p-6">
        <fieldset>
          <legend className="text-lg font-medium">Availability</legend>
          <p className="mt-1 text-sm text-ink/60">
            Customers only see “In Stock” or “Out of Stock”. The quantity is for staff.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-sm ${
                !inStock ? "border-ink bg-surface" : "border-line bg-surface"
              }`}
            >
              <input
                type="radio"
                name="availability"
                value="out"
                checked={!inStock}
                onChange={() => {
                  setInStock(false);
                  setFieldErrors((previous) => ({ ...previous, stockQty: undefined }));
                }}
                disabled={formLocked}
                className="h-5 w-5 accent-ink"
              />
              <span>
                <span className="block font-medium">Out of stock</span>
                <span className="mt-0.5 block text-xs text-ink/60">
                  Safe default; customers see Out of Stock
                </span>
              </span>
            </label>
            <label
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 text-sm ${
                inStock ? "border-ink bg-surface" : "border-line bg-surface"
              }`}
            >
              <input
                type="radio"
                name="availability"
                value="in"
                checked={inStock}
                onChange={() => setInStock(true)}
                disabled={formLocked}
                className="h-5 w-5 accent-ink"
              />
              <span>
                <span className="block font-medium">In stock</span>
                <span className="mt-0.5 block text-xs text-ink/60">
                  Enter how many units are available
                </span>
              </span>
            </label>
          </div>
          {inStock ? (
            <div className="mt-4 max-w-xs">
              <label htmlFor="listing-stock-qty" className="text-sm font-medium">
                Stock quantity
              </label>
              <input
                id="listing-stock-qty"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={stockQty}
                onChange={(event) => {
                  setStockQty(event.target.value);
                  clearFieldError("stockQty");
                }}
                disabled={formLocked}
                aria-invalid={Boolean(fieldErrors.stockQty)}
                aria-describedby={
                  fieldErrors.stockQty ? "listing-stock-qty-error" : "stock-qty-hint"
                }
                className={inputClass("stockQty")}
              />
              <p id="stock-qty-hint" className="mt-1 text-xs text-ink/60">
                Only staff see this number. Customers see In Stock / Out of Stock.
              </p>
              {fieldErrors.stockQty ? (
                <p id="listing-stock-qty-error" role="alert" className="mt-1 text-xs text-danger">
                  {fieldErrors.stockQty}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-xs text-ink/60">
              You can restock or adjust stock later from Inventory.
            </p>
          )}
        </fieldset>
      </section>

      <div
        style={keyboardOffset > 0 ? { bottom: keyboardOffset } : undefined}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 backdrop-blur"
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p aria-live="polite" className="text-sm text-ink/70">
            {pendingUpload
              ? `Uploading ${pendingUpload.file.name}… ${pendingUpload.progress}%`
              : submitting
                ? pendingAction === "publish"
                  ? "Creating and publishing…"
                  : "Saving draft…"
                : locked
                  ? "Draft created — finish or retry photos below"
                  : totalPhotos > 0
                    ? `${totalPhotos} photo${totalPhotos === 1 ? "" : "s"} ready`
                    : "No photos yet"}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void submit("draft")}
              disabled={actionsDisabled}
              className="min-h-11 flex-1 rounded-lg border border-line px-4 text-sm font-medium disabled:opacity-40 sm:flex-none"
            >
              {submitting && pendingAction === "draft" ? "Saving draft…" : "Save as draft"}
            </button>
            <button
              type="button"
              onClick={() => void submit("publish")}
              disabled={actionsDisabled}
              className="min-h-11 flex-1 rounded-lg bg-ink px-5 text-sm font-medium text-paper disabled:opacity-40 sm:flex-none"
            >
              {submitting && pendingAction === "publish" ? "Publishing…" : "Publish"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
