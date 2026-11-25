import { randomUUID } from "node:crypto";
import { encode as encodeBlurhash } from "blurhash";
import sharp from "sharp";
import { MediaError } from "./errors";
import type { ImageVariant, ImageVariantSet, PreparedImage } from "./types";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MIN_IMAGE_WIDTH = 800;
export const MIN_IMAGE_HEIGHT = 1000;
export const MAX_IMAGE_DIMENSION = 6000;
export const IMAGE_SIZES = [400, 800, 1600, 2400] as const;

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

export async function prepareImage(input: {
  productId: string;
  buffer: Buffer;
  publicBaseUrl: string;
}): Promise<PreparedImage> {
  await validateImage(input.buffer);

  const imageId = randomUUID();
  const prefix = `products/${input.productId}/${imageId}`;
  const files: PreparedImage["files"] = [];
  const variants: Record<string, ImageVariantSet> = {};

  const original = await sharp(input.buffer)
    .rotate()
    .resize({
      width: MAX_IMAGE_DIMENSION,
      height: MAX_IMAGE_DIMENSION,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 90, effort: 4 })
    .toBuffer({ resolveWithObject: true });

  const originalKey = `${prefix}/original.webp`;
  files.push({
    key: originalKey,
    body: original.data,
    contentType: "image/webp",
  });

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

  for (const size of IMAGE_SIZES) {
    const resized = sharp(input.buffer)
      .rotate()
      .resize({
        width: size,
        withoutEnlargement: true,
      });

    const [avif, webp] = await Promise.all([
      resized.clone().avif({ quality: 52, effort: 4 }).toBuffer({ resolveWithObject: true }),
      resized.clone().webp({ quality: 82, effort: 4 }).toBuffer({ resolveWithObject: true }),
    ]);

    const avifKey = `${prefix}/${size}.avif`;
    const webpKey = `${prefix}/${size}.webp`;

    files.push(
      { key: avifKey, body: avif.data, contentType: "image/avif" },
      { key: webpKey, body: webp.data, contentType: "image/webp" },
    );

    variants[String(size)] = {
      avif: variant(
        input.publicBaseUrl,
        avifKey,
        avif.info.width,
        avif.info.height,
        "avif",
      ),
      webp: variant(
        input.publicBaseUrl,
        webpKey,
        webp.info.width,
        webp.info.height,
        "webp",
      ),
    };
  }

  return {
    imageId,
    r2Key: originalKey,
    baseUrl: input.publicBaseUrl.replace(/\/+$/, ""),
    width: original.info.width,
    height: original.info.height,
    blurHash,
    variants,
    files,
  };
}

export function imageKeys(productId: string, imageId: string): string[] {
  const prefix = `products/${productId}/${imageId}`;
  return [
    `${prefix}/original.webp`,
    ...IMAGE_SIZES.flatMap((size) => [
      `${prefix}/${size}.avif`,
      `${prefix}/${size}.webp`,
    ]),
  ];
}
