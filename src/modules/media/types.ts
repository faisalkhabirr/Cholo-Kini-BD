export type MediaStorage = {
  putObject(input: {
    key: string;
    body: Uint8Array;
    contentType: string;
  }): Promise<void>;
  getObject(key: string): Promise<Uint8Array>;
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

export type PreparedImageFile = {
  key: string;
  body: Buffer;
  contentType: string;
};

export type FastPreparedImage = {
  imageId: string;
  quickKey: string;
  originalKey: string;
  baseUrl: string;
  width: number;
  height: number;
  quickWidth: number;
  quickHeight: number;
  files: PreparedImageFile[];
};

export type ProcessedVariants = {
  r2Key: string;
  width: number;
  height: number;
  blurHash: string;
  variants: Record<string, ImageVariantSet>;
  files: PreparedImageFile[];
};

export type UploadedImage = {
  imageId: string;
  r2Key: string;
  baseUrl: string;
  width: number;
  height: number;
  blurHash: string | null;
};

export type ProcessedImage = {
  r2Key: string;
  width: number;
  height: number;
  blurHash: string;
  variants: Record<string, ImageVariantSet>;
};
