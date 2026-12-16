import { env } from "@/lib/env";
import { R2Storage } from "./r2";
import {
  isProcessingImageKey,
  imageKeys,
  originalImageKey,
} from "./image-paths";
import { prepareImageFast, prepareImageVariants } from "./sharp";
import type { MediaStorage, ProcessedImage, UploadedImage } from "./types";

export function createMediaService(
  storage: MediaStorage,
  publicBaseUrl: string,
) {
  return {
    async uploadProductImage(input: {
      productId: string;
      buffer: Buffer;
    }): Promise<UploadedImage> {
      const prepared = await prepareImageFast({
        productId: input.productId,
        buffer: input.buffer,
        publicBaseUrl,
      });

      await Promise.all(
        prepared.files.map((file) =>
          storage.putObject({
            key: file.key,
            body: file.body,
            contentType: file.contentType,
          }),
        ),
      );

      return {
        imageId: prepared.imageId,
        r2Key: prepared.quickKey,
        baseUrl: prepared.baseUrl,
        width: prepared.width,
        height: prepared.height,
        blurHash: null,
      };
    },

    async processProductImage(input: {
      productId: string;
      imageId: string;
    }): Promise<ProcessedImage> {
      const source = await storage.getObject(
        originalImageKey(input.productId, input.imageId),
      );
      const processed = await prepareImageVariants({
        productId: input.productId,
        imageId: input.imageId,
        buffer: Buffer.from(source),
        publicBaseUrl,
      });

      await Promise.all(
        processed.files.map((file) =>
          storage.putObject({
            key: file.key,
            body: file.body,
            contentType: file.contentType,
          }),
        ),
      );

      return {
        r2Key: processed.r2Key,
        width: processed.width,
        height: processed.height,
        blurHash: processed.blurHash,
        variants: processed.variants,
      };
    },

    async deleteProductImage(input: {
      productId: string;
      imageId: string;
    }): Promise<void> {
      for (const key of imageKeys(input.productId, input.imageId)) {
        await storage.deleteObject(key);
      }
    },
  };
}

export function isImageProcessing(r2Key: string): boolean {
  return isProcessingImageKey(r2Key);
}

export const mediaService = createMediaService(
  new R2Storage(),
  env.R2_PUBLIC_BASE_URL ?? "",
);
