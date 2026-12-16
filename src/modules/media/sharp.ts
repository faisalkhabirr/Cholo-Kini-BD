import { randomUUID } from "node:crypto";
import { encode as encodeBlurhash } from "blurhash";
import sharp from "sharp";
import { MediaError } from "./errors";
import {
  IMAGE_SIZES,
  MAX_ORIGINAL_EDGE,
  QUICK_WEBP_WIDTH,
  imagePrefix,
  originalImageKey,
  quickImageKey,
} from "./image-paths";
import type {
  FastPreparedImage,
  ImageVariant,
  ImageVariantSet,
  PreparedImageFile,
  ProcessedVariants,
} from "./types";

// Keep libvips single-threaded so request-time image work cannot starve
// customer page rendering on the shared VPS.
sharp.concurrency(1);

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MIN_IMAGE_WIDTH = 800;
export const MIN_IMAGE_HEIGHT = 1000;
export const MAX_IMAGE_DIMENSION = 6000;

type ImageFormat = "jpeg" | "png" | "webp";

function startsWith(buffer: Uint8Array, bytes: number[]): boolean {
  return bytes.every((byte, index) => buffer[index] === byte);
}

export function detectImageFormat(buffer: Uint8Array): ImageFormat | null {
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return "jpeg";
  }

  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "png";
  }

  if (
    buffer.length >= 12 &&
    String.fromCharCode(...buffer.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...buffer.slice(8, 12)) === "WEBP"
  ) {
    return "webp";
  }

  return null;
}

export async function validateImage(buffer: Uint8Array): Promise<{
  format: ImageFormat;
  width: number;
  height: number;
}> {
  if (buffer.length === 0) {
    throw new MediaError("EMPTY_FILE", "The uploaded file is empty.");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new MediaError("FILE_TOO_LARGE", "Images must be 8 MB or smaller.");
  }

  const format = detectImageFormat(buffer);
  if (!format) {
    throw new MediaError(
      "UNSUPPORTED_TYPE",
      "Only JPEG, PNG, and WebP images are accepted.",
    );
  }

  const metadata = await sharp(buffer).metadata();
  const orientation = metadata.orientation ?? 1;
  const swapsDimensions = orientation >= 5 && orientation <= 8;
  const width = swapsDimensions ? metadata.height : metadata.width;
  const height = swapsDimensions ? metadata.width : metadata.height;

  if (!width || !height) {
    throw new MediaError("INVALID_IMAGE", "The image dimensions could not be read.");
  }

  if (width < MIN_IMAGE_WIDTH || height < MIN_IMAGE_HEIGHT) {
    throw new MediaError(
      "IMAGE_TOO_SMALL",
      `Images must be at least ${MIN_IMAGE_WIDTH}×${MIN_IMAGE_HEIGHT}px.`,
    );
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new MediaError(
      "IMAGE_TOO_LARGE",
      `Images must be at most ${MAX_IMAGE_DIMENSION}×${MAX_IMAGE_DIMENSION}px.`,
    );
  }

  return { format, width, height };
}

function joinUrl(baseUrl: string, key: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  return base ? `${base}/${key}` : `/${key}`;
}

function variant(
  baseUrl: string,
  key: string,
  width: number,
  height: number,
  format: "avif" | "webp",
): ImageVariant {
  return {
    key,
    url: joinUrl(baseUrl, key),
    width,
    height,
    format,
  };
}

/**
 * Synchronous request-time work: validate, rotate, cap the longest edge at
 * 2400px, encode the canonical original.webp, and encode a small quick WebP
 * the storefront can render immediately. Remaining sizes/AVIF run in the
 * background worker.
 */
export async function prepareImageFast(input: {
  productId: string;
  buffer: Buffer;
  publicBaseUrl: string;
}): Promise<FastPreparedImage> {
  await validateImage(input.buffer);

  const original = await sharp(input.buffer)
    .rotate()
    .resize({
      width: MAX_ORIGINAL_EDGE,
      height: MAX_ORIGINAL_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 82, effort: 2 })
    .toBuffer({ resolveWithObject: true });

  const width = original.info.width;
  const height = original.info.height;

  let quick = { data: original.data, info: { width, height } };
  if (width > QUICK_WEBP_WIDTH) {
    quick = await sharp(original.data)
      .rotate()
      .resize({ width: QUICK_WEBP_WIDTH, withoutEnlargement: true })
      .webp({ quality: 76, effort: 2 })
      .toBuffer({ resolveWithObject: true });
  }

  const imageId = randomUUID();
  const originalKey = originalImageKey(input.productId, imageId);
  const quickKey = quickImageKey(input.productId, imageId);
  const baseUrl = input.publicBaseUrl.replace(/\/+$/, "");

  const files: PreparedImageFile[] = [
    {
      key: originalKey,
      body: original.data,
      contentType: "image/webp",
    },
    {
      key: quickKey,
      body: quick.data,
      contentType: "image/webp",
    },
  ];

  return {
    imageId,
    quickKey,
    originalKey,
    baseUrl,
    width,
    height,
    quickWidth: quick.info.width,
    quickHeight: quick.info.height,
    files,
  };
}

/**
 * Background variant generation from the downscaled original.webp. Reuses the
 * original bytes for the largest right-sized WebP, deduplicates sizes larger
 * than the source, and keeps AVIF work background-only.
 */
export async function prepareImageVariants(input: {
  productId: string;
  imageId: string;
  buffer: Buffer;
  publicBaseUrl: string;
}): Promise<ProcessedVariants> {
  const metadata = await sharp(input.buffer).metadata();
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (!width || !height) {
    throw new MediaError("INVALID_IMAGE", "The original image could not be decoded.");
  }

  const baseUrl = input.publicBaseUrl.replace(/\/+$/, "");
  const prefix = imagePrefix(input.productId, input.imageId);
  const files: PreparedImageFile[] = [];
  const variants: Record<string, ImageVariantSet> = {};

  const blurSource = await sharp(input.buffer)
    .rotate()
    .resize({ width: 32, height: 32, fit: "inside" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const blurHash = encodeBlurhash(
    new Uint8ClampedArray(blurSource.data),
    blurSource.info.width,
    blurSource.info.height,
    4,
    4,
  );

  const cache = new Map<
    number,
    {
      webp: { data: Buffer; width: number; height: number };
      avif: { data: Buffer; width: number; height: number };
    }
  >();

  for (const size of IMAGE_SIZES) {
    const targetWidth = Math.min(size, width);
    let pair = cache.get(targetWidth);
    if (!pair) {
      let webp: { data: Buffer; width: number; height: number };
      if (targetWidth === width) {
        webp = { data: input.buffer, width, height };
      } else {
        const webpOutput = await sharp(input.buffer)
          .rotate()
          .resize({ width: size, withoutEnlargement: true })
          .webp({ quality: 82, effort: 2 })
          .toBuffer({ resolveWithObject: true });
        webp = {
          data: webpOutput.data,
          width: webpOutput.info.width,
          height: webpOutput.info.height,
        };
      }

      const avifOutput = await sharp(input.buffer)
        .rotate()
        .resize({ width: size, withoutEnlargement: true })
        .avif({ quality: 50, effort: 2 })
        .toBuffer({ resolveWithObject: true });

      pair = {
        webp,
        avif: {
          data: avifOutput.data,
          width: avifOutput.info.width,
          height: avifOutput.info.height,
        },
      };
      cache.set(targetWidth, pair);
    }

    const avifKey = `${prefix}/${size}.avif`;
    const webpKey = `${prefix}/${size}.webp`;
    files.push(
      { key: avifKey, body: pair.avif.data, contentType: "image/avif" },
      { key: webpKey, body: pair.webp.data, contentType: "image/webp" },
    );
    variants[String(size)] = {
      avif: variant(baseUrl, avifKey, pair.avif.width, pair.avif.height, "avif"),
      webp: variant(baseUrl, webpKey, pair.webp.width, pair.webp.height, "webp"),
    };
  }

  return {
    r2Key: originalImageKey(input.productId, input.imageId),
    width,
    height,
    blurHash,
    variants,
    files,
  };
}
