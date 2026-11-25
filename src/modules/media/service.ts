import { env } from "@/lib/env";
import { R2Storage } from "./r2";
import { imageKeys, prepareImage } from "./sharp";
import type { MediaStorage, UploadedImage } from "./types";

export function createMediaService(
  storage: MediaStorage,
  publicBaseUrl: string,
) {
  return {
    async uploadProductImage(input: {
      productId: string;
      buffer: Buffer;
    }): Promise<UploadedImage> {
      const prepared = await prepareImage({
        productId: input.productId,
        buffer: input.buffer,
        publicBaseUrl,
      });

      for (const file of prepared.files) {
        await storage.putObject({
          key: file.key,
          body: file.body,
          contentType: file.contentType,
        });
      }

      return {
        imageId: prepared.imageId,
        r2Key: prepared.r2Key,
        baseUrl: prepared.baseUrl,
        width: prepared.width,
        height: prepared.height,
        blurHash: prepared.blurHash,
        variants: prepared.variants,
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

export const mediaService = createMediaService(
  new R2Storage(),
  env.R2_PUBLIC_BASE_URL ?? "",
);
