export const IMAGE_SIZES = [400, 800, 1600, 2400] as const;
export type ImageSize = (typeof IMAGE_SIZES)[number];
export type ImageFormat = "webp" | "avif";

export const ORIGINAL_IMAGE_FILENAME = "original.webp";
export const QUICK_IMAGE_FILENAME = "quick.webp";
export const QUICK_WEBP_WIDTH = 1200;
export const MAX_ORIGINAL_EDGE = 2400;

export function imagePrefix(productId: string, imageId: string): string {
  return `products/${productId}/${imageId}`;
}

export function originalImageKey(productId: string, imageId: string): string {
  return `${imagePrefix(productId, imageId)}/${ORIGINAL_IMAGE_FILENAME}`;
}

export function quickImageKey(productId: string, imageId: string): string {
  return `${imagePrefix(productId, imageId)}/${QUICK_IMAGE_FILENAME}`;
}

export function imageKeys(productId: string, imageId: string): string[] {
  const prefix = imagePrefix(productId, imageId);
  return [
    `${prefix}/${ORIGINAL_IMAGE_FILENAME}`,
    `${prefix}/${QUICK_IMAGE_FILENAME}`,
    ...IMAGE_SIZES.flatMap((size) => [
      `${prefix}/${size}.avif`,
      `${prefix}/${size}.webp`,
    ]),
  ];
}

/**
 * New uploads store the quick WebP key in product_images.r2_key until the
 * background worker has uploaded every size/AVIF variant and atomically
 * switches r2_key to original.webp. Existing rows always end in original.webp.
 */
export function isProcessingImageKey(r2Key: string): boolean {
  return r2Key.endsWith(`/${QUICK_IMAGE_FILENAME}`);
}

export function imageVariantKey(
  r2Key: string,
  size: ImageSize,
  format: ImageFormat = "webp",
): string {
  if (isProcessingImageKey(r2Key)) return r2Key;
  return r2Key.replace(
    new RegExp(`${ORIGINAL_IMAGE_FILENAME.replace(".", "\\.")}$`),
    `${size}.${format}`,
  );
}

export function imageVariantUrl(
  baseUrl: string,
  r2Key: string,
  size: ImageSize,
  format: ImageFormat = "webp",
): string {
  const base = baseUrl.replace(/\/+$/, "");
  const key = imageVariantKey(r2Key, size, format);
  return base ? `${base}/${key}` : `/${key}`;
}
