import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createMediaService } from "@/modules/media/service";
import {
  imageKeys,
  isProcessingImageKey,
  imageVariantKey,
  imageVariantUrl,
} from "@/modules/media/image-paths";
import {
  prepareImageFast,
  prepareImageVariants,
  validateImage,
} from "@/modules/media/sharp";
import type { MediaStorage } from "@/modules/media/types";

async function jpegFixture(width = 1200, height = 1500): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 190, g: 90, b: 45 },
    },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe("image validation", () => {
  it("rejects SVG", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100"/></svg>',
    );

    await expect(validateImage(svg)).rejects.toMatchObject({
      code: "UNSUPPORTED_TYPE",
    });
  });

  it("rejects GIF", async () => {
    const gif = Buffer.from("GIF89a0000000000000000", "ascii");
    await expect(validateImage(gif)).rejects.toMatchObject({
      code: "UNSUPPORTED_TYPE",
    });
  });

  it("rejects files over 8 MB", async () => {
    const oversized = Buffer.alloc(8 * 1024 * 1024 + 1);
    await expect(validateImage(oversized)).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
    });
  });

  it("rejects images below the minimum dimensions", async () => {
    const small = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .jpeg()
      .toBuffer();

    await expect(validateImage(small)).rejects.toMatchObject({
      code: "IMAGE_TOO_SMALL",
    });
  });
});

describe("image paths and processing fallback", () => {
  it("returns the expected R2 key set including quick/original for deletion", () => {
    const keys = imageKeys("product-1", "image-1");
    expect(keys).toHaveLength(10);
    expect(keys).toContain("products/product-1/image-1/original.webp");
    expect(keys).toContain("products/product-1/image-1/quick.webp");
    expect(keys).toContain("products/product-1/image-1/400.avif");
    expect(keys).toContain("products/product-1/image-1/2400.webp");
  });

  it("uses quick.webp for every size while processing and sized WebP when ready", () => {
    const quickKey = "products/p/i/quick.webp";
    const finalKey = "products/p/i/original.webp";
    expect(isProcessingImageKey(quickKey)).toBe(true);
    expect(isProcessingImageKey(finalKey)).toBe(false);
    expect(imageVariantKey(quickKey, 800)).toBe(quickKey);
    expect(imageVariantUrl("https://cdn.test", quickKey, 400)).toBe(
      "https://cdn.test/products/p/i/quick.webp",
    );
    expect(imageVariantKey(finalKey, 800)).toBe("products/p/i/800.webp");
    expect(imageVariantUrl("https://cdn.test", finalKey, 2400)).toBe(
      "https://cdn.test/products/p/i/2400.webp",
    );
  });
});

describe("fast image preparation", () => {
  it("creates a downscaled original WebP and a quick WebP only", async () => {
    const source = await sharp({
      create: {
        width: 4000,
        height: 3000,
        channels: 3,
        background: { r: 100, g: 120, b: 180 },
      },
    })
      .jpeg({ quality: 85 })
      .toBuffer();
    const prepared = await prepareImageFast({
      productId: "product-1",
      buffer: source,
      publicBaseUrl: "https://cdn.test",
    });

    expect(prepared.imageId).toMatch(/^[0-9a-f-]{36}$/);
    expect(prepared.width).toBe(2400);
    expect(prepared.height).toBe(1800);
    expect(prepared.quickWidth).toBe(1200);
    expect(prepared.quickHeight).toBe(900);
    expect(prepared.originalKey).toMatch(/^products\/product-1\/.+\/original\.webp$/);
    expect(prepared.quickKey).toMatch(/^products\/product-1\/.+\/quick\.webp$/);
    expect(prepared.files.map((file) => file.key)).toEqual([
      prepared.originalKey,
      prepared.quickKey,
    ]);
    expect(prepared.files.every((file) => file.contentType === "image/webp")).toBe(true);
  });

  it("rotates and strips EXIF metadata from the cleaned original", async () => {
    const source = await sharp({
      create: {
        width: 1200,
        height: 1500,
        channels: 3,
        background: { r: 20, g: 40, b: 60 },
      },
    })
      .jpeg()
      .withExif({ IFD0: { Copyright: "test-owner" } })
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const prepared = await prepareImageFast({
      productId: "product-1",
      buffer: source,
      publicBaseUrl: "https://cdn.test",
    });
    expect(prepared.width).toBe(1500);
    expect(prepared.height).toBe(1200);
    const original = prepared.files.find((file) => file.key.endsWith("original.webp"));
    expect(original).toBeDefined();
    const metadata = await sharp(original!.body).metadata();
    expect(metadata.exif).toBeUndefined();
  });
});

describe("background variant preparation", () => {
  it("generates all WebP sizes and AVIF variants with blurhash from the original", async () => {
    const source = await jpegFixture(1200, 1500);
    const fast = await prepareImageFast({
      productId: "product-1",
      buffer: source,
      publicBaseUrl: "https://cdn.test",
    });
    const original = fast.files.find((file) => file.key === fast.originalKey)!;
    const processed = await prepareImageVariants({
      productId: "product-1",
      imageId: fast.imageId,
      buffer: original.body,
      publicBaseUrl: "https://cdn.test",
    });

    expect(processed.r2Key).toBe(fast.originalKey);
    expect(processed.blurHash.length).toBeGreaterThan(0);
    expect(processed.files).toHaveLength(8);
    expect(processed.files.filter((file) => file.contentType === "image/avif")).toHaveLength(4);
    expect(processed.files.filter((file) => file.contentType === "image/webp")).toHaveLength(4);
    expect(Object.keys(processed.variants).sort()).toEqual(["1600", "2400", "400", "800"]);
    expect(processed.variants["400"]?.webp.url).toBe(
      `https://cdn.test/products/product-1/${fast.imageId}/400.webp`,
    );
    expect(processed.variants["2400"]?.webp.width).toBe(1200);
  });
});

describe("media service", () => {
  it("uploads quick + original, processes variants, and deletes all keys", async () => {
    const puts: Array<{ key: string; contentType: string }> = [];
    const deletes: string[] = [];
    const source = await jpegFixture(900, 1100);
    const storage: MediaStorage = {
      async putObject(input) {
        puts.push({ key: input.key, contentType: input.contentType });
      },
      async getObject() {
        return source;
      },
      async deleteObject(key) {
        deletes.push(key);
      },
    };

    const service = createMediaService(storage, "https://cdn.test");
    const image = await service.uploadProductImage({
      productId: "product-1",
      buffer: source,
    });
    expect(puts).toHaveLength(2);
    expect(puts.every((put) => put.contentType === "image/webp")).toBe(true);
    expect(isProcessingImageKey(image.r2Key)).toBe(true);
    expect(image.blurHash).toBeNull();

    const processed = await service.processProductImage({
      productId: "product-1",
      imageId: image.imageId,
    });
    expect(processed.r2Key).toBe(
      `products/product-1/${image.imageId}/original.webp`,
    );
    expect(puts).toHaveLength(10);
    expect(puts.filter((put) => put.contentType === "image/avif")).toHaveLength(4);
    expect(processed.blurHash.length).toBeGreaterThan(0);

    await service.deleteProductImage({
      productId: "product-1",
      imageId: image.imageId,
    });
    expect(deletes).toHaveLength(10);
  });
});
