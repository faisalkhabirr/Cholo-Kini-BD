import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createMediaService } from "@/modules/media/service";
import {
  imageKeys,
  prepareImage,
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

describe("image preparation", () => {
  it("generates original, AVIF, and WebP variants", async () => {
    const source = await jpegFixture();
    const image = await prepareImage({
      productId: "product-1",
      buffer: source,
      publicBaseUrl: "https://cdn.test",
    });

    expect(image.imageId).toMatch(/^[0-9a-f-]{36}$/);
    expect(image.r2Key).toMatch(/^products\/product-1\/.+\/original\.webp$/);
    expect(image.files).toHaveLength(9);
    expect(image.blurHash.length).toBeGreaterThan(0);
    expect(Object.keys(image.variants).sort()).toEqual(["1600", "2400", "400", "800"]);
    expect(image.variants["400"]?.avif.url).toBe(
      `https://cdn.test/products/product-1/${image.imageId}/400.avif`,
    );
    expect(image.variants["400"]?.avif.width).toBe(400);
    expect(image.variants["400"]?.avif.height).toBe(500);
    expect(image.variants["2400"]?.webp.width).toBe(1200);
  });

  it("strips EXIF metadata from the cleaned original", async () => {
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
      .toBuffer();

    const image = await prepareImage({
      productId: "product-1",
      buffer: source,
      publicBaseUrl: "https://cdn.test",
    });

    const original = image.files.find((file) => file.key.endsWith("original.webp"));
    expect(original).toBeDefined();

    const metadata = await sharp(original!.body).metadata();
    expect(metadata.exif).toBeUndefined();
  });

  it("rotates according to EXIF orientation", async () => {
    const source = await sharp({
      create: {
        width: 1200,
        height: 1500,
        channels: 3,
        background: { r: 20, g: 40, b: 60 },
      },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const image = await prepareImage({
      productId: "product-1",
      buffer: source,
      publicBaseUrl: "https://cdn.test",
    });

    expect(image.width).toBe(1500);
    expect(image.height).toBe(1200);
  });

  it("returns the expected R2 key set for deletion", () => {
    const keys = imageKeys("product-1", "image-1");
    expect(keys).toHaveLength(9);
    expect(keys).toContain("products/product-1/image-1/original.webp");
    expect(keys).toContain("products/product-1/image-1/400.avif");
    expect(keys).toContain("products/product-1/image-1/2400.webp");
  });
});

describe("media service", () => {
  it("uploads all variants and deletes all keys through the storage adapter", async () => {
    const puts: Array<{ key: string; contentType: string }> = [];
    const deletes: string[] = [];
    const storage: MediaStorage = {
      async putObject(input) {
        puts.push({ key: input.key, contentType: input.contentType });
      },
      async deleteObject(key) {
        deletes.push(key);
      },
    };

    const service = createMediaService(storage, "https://cdn.test");
    const source = await jpegFixture();
    const image = await service.uploadProductImage({
      productId: "product-1",
      buffer: source,
    });

    expect(puts).toHaveLength(9);
    expect(puts.filter((put) => put.contentType === "image/avif")).toHaveLength(4);
    expect(puts.filter((put) => put.contentType === "image/webp")).toHaveLength(5);

    await service.deleteProductImage({
      productId: "product-1",
      imageId: image.imageId,
    });
    expect(deletes).toHaveLength(9);
  });
});
