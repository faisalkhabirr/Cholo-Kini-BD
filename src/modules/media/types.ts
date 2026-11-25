export type MediaStorage = {
  putObject(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<void>;
  deleteObject(key: string): Promise<void>;
};

export type ImageVariant = {
  key: string;
  url: string;
  width: number;
  height: number;
  format: "avif" | "webp";
};

export type ImageVariantSet = {
  avif: ImageVariant;
  webp: ImageVariant;
};

export type PreparedImage = {
  imageId: string;
  r2Key: string;
  baseUrl: string;
  width: number;
  height: number;
  blurHash: string;
  variants: Record<string, ImageVariantSet>;
  files: Array<{
    key: string;
    body: Buffer;
    contentType: string;
  }>;
};

export type UploadedImage = Omit<PreparedImage, "files">;
