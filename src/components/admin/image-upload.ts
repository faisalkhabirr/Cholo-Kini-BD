import type { AdminProduct } from "@/modules/catalog/service";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGES = 10;
export const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
// Phone photos up to 8 MB can take well over 30 seconds on mobile data.
export const IMAGE_UPLOAD_TIMEOUT_MS = 120_000;

export type PendingImageStatus = "pending" | "uploading" | "failed";

export type PendingImage = {
  id: string;
  file: File;
  previewUrl: string;
  status: PendingImageStatus;
  progress: number;
  error: string | null;
};

export type ImageCandidate = {
  name: string;
  type: string;
  size: number;
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateImageCandidate(
  file: ImageCandidate,
  slotsRemaining: number,
): string | null {
  if (slotsRemaining <= 0) {
    return `${file.name}: a product can have at most ${MAX_IMAGES} images.`;
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return `${file.name}: only JPEG, PNG, or WebP images are allowed.`;
  }
  if (file.size === 0) {
    return `${file.name}: the file is empty.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `${file.name}: larger than 8 MB.`;
  }
  return null;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function uploadProductImageFile(
  productId: string,
  file: File,
  options: {
    onProgress?: (percent: number) => void;
    timeoutMs?: number;
  } = {},
): Promise<AdminProduct> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      callback();
    };

    xhr.open("POST", `/api/v1/admin/products/${productId}/images`);
    xhr.timeout = options.timeoutMs ?? IMAGE_UPLOAD_TIMEOUT_MS;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        options.onProgress?.(
          Math.min(99, Math.round((event.loaded / event.total) * 100)),
        );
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
        options.onProgress?.(100);
        finish(() => resolve(body!.data!.product!));
        return;
      }
      finish(() =>
        reject(
          new Error(
            body?.detail ?? body?.title ?? `Upload failed (HTTP ${xhr.status}).`,
          ),
        ),
      );
    };
    xhr.onerror = () =>
      finish(() => reject(new Error("Network error during upload.")));
    xhr.ontimeout = () =>
      finish(() =>
        reject(
          new Error("Upload took too long. Check your connection and retry."),
        ),
      );
    xhr.onabort = () => finish(() => reject(new Error("Upload cancelled.")));
    const form = new FormData();
    form.append("files", file);
    xhr.send(form);
  });
}

export function createPendingImage(file: File): PendingImage {
  return {
    id: newId(),
    file,
    previewUrl: URL.createObjectURL(file),
    status: "pending",
    progress: 0,
    error: null,
  };
}
