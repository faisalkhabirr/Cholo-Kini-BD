"use client";

import useEmblaCarousel from "embla-carousel-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { ProductImage } from "./product-image";
import type { PublicProductDetail } from "@/modules/catalog/public";

type Image = PublicProductDetail["images"][number];

const ProductLightbox = dynamic(
  () => import("./product-lightbox").then((module) => module.ProductLightbox),
  { ssr: false },
);

export function ProductGallery({
  images,
  productName,
}: {
  images: Image[];
  productName: string;
}) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: false });
  const [selected, setSelected] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [hoverZoom, setHoverZoom] = useState(false);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelected(emblaApi.selectedScrollSnap());
    setCanPrev(emblaApi.canScrollPrev());
    setCanNext(emblaApi.canScrollNext());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on("select", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
    };
  }, [emblaApi, onSelect]);

  if (images.length === 0) {
    return (
      <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <div className="flex gap-2 overflow-x-auto pb-1 sm:w-24 sm:flex-col sm:overflow-visible sm:pb-0">
          <div
            aria-hidden="true"
            className="flex aspect-[4/5] w-16 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-surface font-display text-sm text-ink/60 sm:w-full sm:text-base"
          >
            {productName.slice(0, 2).toUpperCase()}
          </div>
        </div>
        <div className="flex aspect-[6/5] min-w-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-ink/10 bg-surface">
          <span className="font-display text-6xl text-ink/60">
            {productName.slice(0, 2).toUpperCase()}
          </span>
          <span className="text-xs text-ink/60">Product photo coming soon</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row">
      <div className="flex gap-2 overflow-x-auto pb-1 sm:w-24 sm:flex-col sm:overflow-visible sm:pb-0">
        {images.map((image, index) => (
          <button
            key={image.id}
            type="button"
            onClick={() => emblaApi?.scrollTo(index)}
            aria-label={`Show image ${index + 1}`}
            aria-current={selected === index}
            className={`relative aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-surface transition-colors sm:w-full ${
              selected === index
                ? "border-accent"
                : "border-ink/10 hover:border-ink/25"
            }`}
          >
            <ProductImage
              src={image.thumbUrl}
              alt={image.alt || `${productName} thumbnail ${index + 1}`}
              width={image.width}
              height={image.height}
              sizes="96px"
              className="h-full w-full object-contain p-1"
            />
          </button>
        ))}
      </div>

      <div className="relative min-w-0 flex-1">
        <div
          ref={emblaRef}
          className="aspect-[6/5] overflow-hidden rounded-xl border border-ink/10 bg-surface"
          aria-roledescription="carousel"
          aria-label={`${productName} images`}
        >
          <div className="flex h-full">
            {images.map((image, index) => (
              <div
                key={image.id}
                className="h-full min-w-0 flex-[0_0_100%]"
              >
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  onMouseEnter={() => setHoverZoom(true)}
                  onMouseLeave={() => setHoverZoom(false)}
                  className="block h-full w-full cursor-zoom-in overflow-hidden"
                  aria-label={`Open image ${index + 1} full screen`}
                >
                  <ProductImage
                    src={image.url}
                    alt={image.alt || productName}
                    width={image.width}
                    height={image.height}
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 80vw, 860px"
                    priority={index === 0}
                    className={`h-full w-full object-contain p-4 transition-transform duration-300 sm:p-8 ${
                      hoverZoom && index === selected ? "scale-[1.03]" : ""
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {images.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => emblaApi?.scrollPrev()}
              disabled={!canPrev}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-ink/10 bg-page/90 text-ink shadow-sm backdrop-blur transition-colors hover:bg-page disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeftIcon className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => emblaApi?.scrollNext()}
              disabled={!canNext}
              aria-label="Next image"
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-ink/10 bg-page/90 text-ink shadow-sm backdrop-blur transition-colors hover:bg-page disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronRightIcon className="h-5 w-5" />
            </button>
          </>
        ) : null}
      </div>

      {lightboxOpen ? (
        <ProductLightbox
          open={lightboxOpen}
          index={selected}
          images={images.map((image) => ({
            id: image.id,
            zoomUrl: image.zoomUrl,
            alt: image.alt,
          }))}
          productName={productName}
          onClose={() => setLightboxOpen(false)}
          onView={(index) => {
            setSelected(index);
            emblaApi?.scrollTo(index);
          }}
        />
      ) : null}
    </div>
  );
}

function ChevronLeftIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function ChevronRightIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
