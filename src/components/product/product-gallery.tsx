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
  discountMinor = 0,
}: {
  images: Image[];
  productName: string;
  discountMinor?: number;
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

  const discountMajor =
    discountMinor > 0
      ? discountMinor % 100 === 0
        ? String(discountMinor / 100)
        : (discountMinor / 100).toFixed(2)
      : null;

  if (images.length === 0) {
    return (
      <div className="flex items-start gap-2.5 sm:gap-3">
        <div className="flex w-14 shrink-0 flex-col gap-2 sm:w-20">
          <div
            aria-hidden="true"
            className="flex aspect-square w-full items-center justify-center rounded-lg border-2 border-ink/10 bg-page font-display text-sm text-ink/50"
          >
            {productName.slice(0, 2).toUpperCase()}
          </div>
        </div>
        <div className="flex aspect-square min-w-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-ink/10 bg-page">
          <span className="font-display text-6xl text-ink/50">
            {productName.slice(0, 2).toUpperCase()}
          </span>
          <span className="text-xs text-ink/60">Product photo coming soon</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 sm:gap-3">
      <div
        className="flex max-h-[300px] w-14 shrink-0 flex-col gap-2 overflow-y-auto sm:max-h-[480px] sm:w-20 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label={`${productName} thumbnails`}
      >
        {images.map((image, index) => (
          <button
            key={image.id}
            type="button"
            onClick={() => emblaApi?.scrollTo(index)}
            aria-label={`Show image ${index + 1}`}
            aria-current={selected === index}
            className={`relative aspect-square w-full shrink-0 overflow-hidden rounded-lg border-2 bg-page transition-colors ${
              selected === index
                ? "border-shop-cta"
                : "border-ink/10 hover:border-ink/25"
            }`}
          >
            <ProductImage
              src={image.thumbUrl}
              alt={image.alt || `${productName} thumbnail ${index + 1}`}
              width={image.width}
              height={image.height}
              sizes="96px"
              className="h-full w-full object-contain p-1.5"
            />
          </button>
        ))}
      </div>

      <div className="relative min-w-0 flex-1">
        <div
          ref={emblaRef}
          className="aspect-square overflow-hidden rounded-xl bg-page"
          aria-roledescription="carousel"
          aria-label={`${productName} images`}
        >
          <div className="flex h-full">
            {images.map((image, index) => (
              <div key={image.id} className="h-full min-w-0 flex-[0_0_100%]">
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
                    className={`h-full w-full object-contain p-5 transition-transform duration-300 sm:p-8 ${
                      hoverZoom && index === selected ? "scale-[1.03]" : ""
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>
        </div>

        {discountMajor ? (
          <div
            data-testid="product-discount-badge"
            className="pointer-events-none absolute right-3 top-3 flex h-16 w-16 flex-col items-center justify-center rounded-full bg-shop-discount text-center text-white shadow-md sm:h-20 sm:w-20"
          >
            <span className="text-base font-bold leading-none sm:text-lg">
              ৳{discountMajor}
            </span>
            <span className="mt-0.5 text-[9px] font-bold uppercase leading-none tracking-wide sm:text-[10px]">
              Discount
            </span>
          </div>
        ) : null}

        {images.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => emblaApi?.scrollPrev()}
              disabled={!canPrev}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-ink/10 bg-page/95 text-ink/70 shadow-md transition-colors hover:bg-page hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ChevronLeftIcon className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => emblaApi?.scrollNext()}
              disabled={!canNext}
              aria-label="Next image"
              className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-ink/10 bg-page/95 text-ink/70 shadow-md transition-colors hover:bg-page hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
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
