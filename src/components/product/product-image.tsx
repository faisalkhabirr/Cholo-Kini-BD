import Image from "next/image";

export type ProductImageProps = {
  src: string;
  alt: string;
  width: number;
  height: number;
  sizes?: string;
  priority?: boolean;
  className?: string;
};

/**
 * Product images are pre-generated as AVIF/WebP variants on R2, so Next.js
 * should not run its own optimizer on top of them.
 */
export function ProductImage({
  src,
  alt,
  width,
  height,
  sizes = "(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw",
  priority = false,
  className,
}: ProductImageProps) {
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      priority={priority}
      // Next 15 no longer derives fetchPriority from `priority`; without this
      // the LCP image gets no early hint.
      fetchPriority={priority ? "high" : undefined}
      unoptimized
      className={className}
    />
  );
}
