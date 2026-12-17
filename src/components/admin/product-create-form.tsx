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
  MAX_COLOR_NAME_LENGTH,
  PRODUCT_COLOR_PALETTE,
  colorSwatchClass,
  isPresetColor,
  normalizeColorName,
  validateCustomColorName,
} from "@/lib/product-colors";
import {
  MAX_IMAGES,
  uploadProductImageFile,
  type PendingImage,
} from "./image-upload";
import { PendingImageCard } from "./pending-image-card";
import { usePendingImages } from "./use-pending-images";
import { useKeyboardOffset } from "./use-keyboard-offset";

type Category = { id: string; name: string };

type ListingField =
  | "photos"
  | "name"
  | "price"
  | "categoryId"
  | "description"
  | "stockQty"
  | "colors";
type FieldErrors = Partial<Record<ListingField, string>>;
type ColorStockErrors = Record<string, string>;

const FIELD_IDS: Record<ListingField, string> = {
  photos: "new-product-photos",
  name: "listing-name",
  price: "listing-price",
  categoryId: "listing-category",
  description: "listing-description",
  stockQty: "listing-stock-qty",
  colors: "listing-color-custom",
};

const SERVER_FIELD_MAP: Record<string, ListingField> = {
  name: "name",
  categoryId: "categoryId",
  description: "description",
  price: "price",
  priceMinor: "price",
  "availability.stockQty": "stockQty",
  "availability.inStock": "stockQty",
  stockQty: "stockQty",
  photos: "photos",
  options: "colors",
};

function mapListingServerErrors(
  errors: ApiFieldErrors,
  colors: string[],
): { fields: FieldErrors; colorStock: ColorStockErrors } {
  const fields: FieldErrors = {};
  const colorStock: ColorStockErrors = {};
  for (const [key, messages] of Object.entries(errors)) {
    const message = messages[0] ?? "Invalid value.";
    const stockMatch = key.match(/^variants\.(\d+)\.openingStockQty$/);
    if (stockMatch) {
      const color = colors[Number(stockMatch[1])];
      if (color && !colorStock[color]) colorStock[color] = message;
      continue;
    }
    const field =
      /^variants\.\d+\.priceMinor$/.test(key)
        ? "price"
        : /^variants\.\d+\.(options|title)$/.test(key)
          ? "colors"
          : SERVER_FIELD_MAP[key];
    if (field && !fields[field]) {
      fields[field] = message;
    }
  }
  return { fields, colorStock };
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
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [customColor, setCustomColor] = useState("");
  const [colorInputError, setColorInputError] = useState<string | null>(null);
  const [colorStock, setColorStock] = useState<Record<string, string>>({});
  const [colorStockErrors, setColorStockErrors] = useState<ColorStockErrors>({});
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

  function clearColorInputError() {
    if (colorInputError) setColorInputError(null);
    if (fieldErrors.colors) clearFieldError("colors");
  }

  function addColor(rawColor: string) {
    const color = normalizeColorName(rawColor);
    setSelectedColors((previous) => [...previous, color]);
    setColorStock((previous) => ({ ...previous, [color]: previous[color] ?? "1" }));
    setColorStockErrors((previous) => {
      if (!(color in previous)) return previous;
      const next = { ...previous };
      delete next[color];
      return next;
    });
    clearColorInputError();
    if (notice) setNotice(null);
  }

  function removeColor(color: string) {
    setSelectedColors((previous) => previous.filter((item) => item !== color));
    setColorStockErrors((previous) => {
      if (!(color in previous)) return previous;
      const next = { ...previous };
      delete next[color];
      return next;
    });
    clearColorInputError();
    if (notice) setNotice(null);
  }

  function togglePresetColor(color: string) {
    if (formLocked) return;
    if (selectedColors.some((item) => item.toLowerCase() === color.toLowerCase())) {
      removeColor(color);
    } else {
      addColor(color);
    }
  }

  function addCustomColor() {
    if (formLocked) return;
    const result = validateCustomColorName(customColor, selectedColors);
    if (!result.ok) {
      setColorInputError(result.message);
      return;
    }
    addColor(result.value);
    setCustomColor("");
  }

  function updateColorStock(color: string, value: string) {
    setColorStock((previous) => ({ ...previous, [color]: value }));
    setColorStockErrors((previous) => {
      if (!(color in previous)) return previous;
      const next = { ...previous };
      delete next[color];
      return next;
    });
  }

  function showErrors(errors: FieldErrors, stockErrors: ColorStockErrors = {}) {
    setFieldErrors(errors);
    setColorStockErrors(stockErrors);
    const keys = Object.keys(errors).filter(
      (key) => errors[key as ListingField],
    ) as ListingField[];
    const stockKeys = Object.keys(stockErrors);
    if (keys.length === 0 && stockKeys.length === 0) {
      setError(null);
      return;
    }
    const summaryErrors: Record<string, string> = {};
    for (const key of keys) {
      const message = errors[key];
      if (message) summaryErrors[key] = message;
    }
    for (const key of stockKeys) {
      summaryErrors[`color:${key}`] = stockErrors[key]!;
    }
    setError(fieldErrorSummary(summaryErrors));
    window.requestAnimationFrame(() => {
      let element: HTMLElement | null = null;
      if (keys.length > 0) {
        element = document.getElementById(FIELD_IDS[keys[0]!]);
      } else {
        const index = selectedColors.indexOf(stockKeys[0]!);
        element = document.getElementById(
          `listing-color-stock-${index >= 0 ? index : 0}`,
        );
      }
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
      element?.focus({ preventScroll: true });
    });
  }

  function validate(action: "publish" | "draft"): {
    errors: FieldErrors;
    colorStockErrors: ColorStockErrors;
    priceMinor: number;
    stockQtyValue: number;
    colorStockValues: Record<string, number>;
  } {
    const errors: FieldErrors = {};
    const stockErrors: ColorStockErrors = {};
    const colorStockValues: Record<string, number> = {};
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
    const hasColors = selectedColors.length > 0;
    const stockValue = inStock && !hasColors ? Number(stockQty) : 0;
    if (
      inStock &&
      !hasColors &&
      (!Number.isInteger(stockValue) || stockValue < 1 || stockValue > 1_000_000)
    ) {
      errors.stockQty = "Enter at least 1 unit in stock.";
    }
    if (inStock && hasColors) {
      for (const color of selectedColors) {
        const raw = (colorStock[color] ?? "1").trim();
        const value = Number(raw);
        if (
          !raw ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 1_000_000
        ) {
          stockErrors[color] = `Enter a whole number (0 or more) for ${color}.`;
        } else {
          colorStockValues[color] = value;
        }
      }
      if (Object.keys(stockErrors).length === 0) {
        const total = selectedColors.reduce(
          (sum, color) => sum + (colorStockValues[color] ?? 0),
          0,
        );
        if (total === 0) {
          stockErrors[selectedColors[0]!] = "Enter stock for at least one color.";
        }
      }
    }
    if (action === "publish" && uploadedCount === 0 && pendingImages.length === 0) {
      errors.photos = "Add at least one photo to publish.";
    }
    return {
      errors,
      colorStockErrors: stockErrors,
      priceMinor,
      stockQtyValue: stockValue,
      colorStockValues,
    };
  }

  function applyServerError(parsed: { message: string; errors: ApiFieldErrors }) {
    const mapped = mapListingServerErrors(parsed.errors, selectedColors);
    if (
      Object.keys(mapped.fields).length > 0 ||
      Object.keys(mapped.colorStock).length > 0
    ) {
      showErrors(mapped.fields, mapped.colorStock);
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
    const {
      errors,
      colorStockErrors: stockErrors,
      priceMinor,
      stockQtyValue,
      colorStockValues,
    } = validate(action);
    showErrors(errors, stockErrors);
    if (
      Object.keys(errors).some((key) => errors[key as ListingField]) ||
      Object.keys(stockErrors).length > 0
    ) {
      return;
    }

    setSubmitting(true);
    setPendingAction(action);
    let productId = createdProductId;
    try {
      if (!productId) {
        const hasColors = selectedColors.length > 0;
        const variants = hasColors
          ? selectedColors.map((color, index) => ({
              title: color,
              options: { color },
              priceMinor,
              weightGrams: 0,
              isActive: true,
              sortOrder: index,
              openingStockQty: inStock ? (colorStockValues[color] ?? 0) : 0,
            }))
          : [
              {
                title: "Default",
                options: {},
                priceMinor,
                weightGrams: 0,
                isActive: true,
                sortOrder: 0,
              },
            ];
        const response = await fetchWithTimeout(
          "/api/v1/admin/products",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: name.trim(),
              categoryId,
              description: description.trim() ? description : undefined,
              ...(hasColors
                ? {}
                : {
                    availability: {
                      inStock,
                      stockQty: inStock ? stockQtyValue : 0,
                    },
                  }),
              variants,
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
  const customSelectedColors = selectedColors.filter((color) => !isPresetColor(color));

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
          <legend className="text-lg font-medium">Colors</legend>
          <p id="listing-colors-help" className="mt-1 text-sm text-ink/60">
            Optional. Select one or more colors. Each color becomes its own variant
            with a separate stock count and SKU.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {PRODUCT_COLOR_PALETTE.map((color) => {
              const selected = selectedColors.some(
                (item) => item.toLowerCase() === color.name.toLowerCase(),
              );
              return (
                <button
                  key={color.name}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => togglePresetColor(color.name)}
                  disabled={formLocked}
                  className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-50 ${
                    selected
                      ? "border-ink bg-sand/40 font-medium"
                      : "border-line bg-surface"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-5 w-5 shrink-0 rounded-full border border-ink/20 ${color.swatchClass}`}
                  />
                  <span className="min-w-0 flex-1 break-words">{color.name}</span>
                  {selected ? (
                    <span aria-hidden="true" className="text-xs font-semibold">
                      ✓
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {customSelectedColors.length > 0 ? (
            <div
              className="mt-3 flex flex-wrap gap-2"
              aria-label="Selected custom colors"
            >
              {customSelectedColors.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => removeColor(color)}
                  disabled={formLocked}
                  aria-label={`Remove ${color}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ink bg-sand/40 px-3 text-sm disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className={`h-4 w-4 rounded-full border border-ink/20 ${colorSwatchClass(color)}`}
                  />
                  <span>{color}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-4">
            <label htmlFor="listing-color-custom" className="text-sm font-medium">
              Other color
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="listing-color-custom"
                value={customColor}
                maxLength={MAX_COLOR_NAME_LENGTH}
                placeholder="e.g. Olive Green"
                onChange={(event) => {
                  setCustomColor(event.target.value);
                  if (colorInputError) setColorInputError(null);
                  if (fieldErrors.colors) clearFieldError("colors");
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addCustomColor();
                  }
                }}
                disabled={formLocked}
                aria-invalid={Boolean(colorInputError || fieldErrors.colors)}
                aria-describedby={
                  colorInputError || fieldErrors.colors
                    ? "listing-colors-error"
                    : "listing-colors-help"
                }
                className={`h-11 min-w-0 flex-1 rounded-lg border bg-surface px-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
                  colorInputError || fieldErrors.colors
                    ? "border-danger"
                    : "border-line"
                }`}
              />
              <button
                type="button"
                onClick={addCustomColor}
                disabled={formLocked}
                className="min-h-11 shrink-0 rounded-lg border border-line px-4 text-sm font-medium disabled:opacity-50"
              >
                Add color
              </button>
            </div>
            {colorInputError || fieldErrors.colors ? (
              <p
                id="listing-colors-error"
                role="alert"
                className="mt-1 text-xs text-danger"
              >
                {colorInputError ?? fieldErrors.colors}
              </p>
            ) : null}
          </div>
          <p className="mt-3 text-xs text-ink/60" aria-live="polite">
            {selectedColors.length === 0
              ? "No colors selected — the product will use one Default variant."
              : `${selectedColors.length} color${selectedColors.length === 1 ? "" : "s"} selected. The price applies to every color and can be edited per color later.`}
          </p>
        </fieldset>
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
                  setColorStockErrors({});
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
            selectedColors.length > 0 ? (
              <div className="mt-4">
                <p className="text-sm font-medium">Stock quantity by color</p>
                <p className="mt-1 text-xs text-ink/60">
                  Each selected color starts with its own quantity. Enter 0 for any
                  color that is out of stock. Only staff see these numbers.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {selectedColors.map((color, index) => {
                    const error = colorStockErrors[color];
                    const inputId = `listing-color-stock-${index}`;
                    return (
                      <div key={color} className="min-w-0">
                        <label
                          htmlFor={inputId}
                          className="flex items-center gap-2 text-sm font-medium"
                        >
                          <span
                            aria-hidden="true"
                            className={`h-4 w-4 rounded-full border border-ink/20 ${colorSwatchClass(color)}`}
                          />
                          {color} quantity
                        </label>
                        <input
                          id={inputId}
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1"
                          value={colorStock[color] ?? "1"}
                          onChange={(event) =>
                            updateColorStock(color, event.target.value)
                          }
                          disabled={formLocked}
                          aria-invalid={Boolean(error)}
                          aria-describedby={
                            error ? `${inputId}-error` : undefined
                          }
                          className={`mt-1.5 h-11 w-full rounded-lg border bg-surface px-3 text-base outline-none focus:border-accent disabled:opacity-60 ${
                            error ? "border-danger" : "border-line"
                          }`}
                        />
                        {error ? (
                          <p
                            id={`${inputId}-error`}
                            role="alert"
                            className="mt-1 text-xs text-danger"
                          >
                            {error}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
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
                  <p
                    id="listing-stock-qty-error"
                    role="alert"
                    className="mt-1 text-xs text-danger"
                  >
                    {fieldErrors.stockQty}
                  </p>
                ) : null}
              </div>
            )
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
