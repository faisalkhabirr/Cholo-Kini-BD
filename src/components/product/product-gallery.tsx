"use client";

import useEmblaCarousel from "embla-carousel-react";
import Lightbox from "yet-another-react-lightbox";
import Thumbnails from "yet-another-react-lightbox/plugins/thumbnails";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import { useCallback, useEffect, useState } from "react";
import { ProductImage } from "./product-image";
import type { PublicProductDetail } from "@/modules/catalog/public";

type Image = PublicProductDetail["images"][number];

export function ProductGallery({
  images,
  productName,
}: {
  images: Image[];
  productName: string;
}) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: false });
  const [selected, setSelected] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [hoverZoom, setHoverZoom] = useState(false);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelected(emblaApi.selectedScrollSnap());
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
      <div className="flex aspect-[4/5] items-center justify-center rounded-2xl bg-sand">
        <span className="font-display text-6xl text-ink/20">
          {productName.slice(0, 2).toUpperCase()}
        </span>
      </div>
    );
  }

  return (
    <div>
      <div
        ref={emblaRef}
        className="overflow-hidden rounded-2xl bg-sand"
        aria-roledescription="carousel"
        aria-label={`${productName} images`}
      >
        <div className="flex">
          {images.map((image, index) => (
            <div key={image.id} className="min-w-0 flex-[0_0_100%]">
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                onMouseEnter={() => setHoverZoom(true)}
                onMouseLeave={() => setHoverZoom(false)}
                className="block w-full cursor-zoom-in overflow-hidden"
                aria-label={`Open image ${index + 1} full screen`}
              >
                <ProductImage
                  src={image.url}
                  alt={image.alt || productName}
                  width={image.width}
                  height={image.height}
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  priority={index === 0}
                  className={`h-full w-full object-cover transition-transform duration-300 ${
                    hoverZoom && index === selected ? "scale-[1.04]" : ""
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </div>

      {images.length > 1 ? (
        <div className="mt-3 grid grid-cols-5 gap-2">
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              onClick={() => emblaApi?.scrollTo(index)}
              aria-label={`Show image ${index + 1}`}
              aria-current={selected === index}
              className={`aspect-[4/5] overflow-hidden rounded-lg border-2 bg-sand ${
                selected === index ? "border-ink" : "border-transparent"
              }`}
            >
              <ProductImage
                src={image.thumbUrl}
                alt={image.alt || `${productName} thumbnail ${index + 1}`}
                width={image.width}
                height={image.height}
                sizes="120px"
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : null}

      <Lightbox
        open={lightboxOpen}
        close={() => setLightboxOpen(false)}
        index={selected}
        slides={images.map((image) => ({
          src: image.zoomUrl,
          alt: image.alt || productName,
        }))}
        plugins={[Zoom, Thumbnails]}
        zoom={{ maxZoomPixelRatio: 3 }}
        thumbnails={{ width: 96, height: 120, border: 0, borderRadius: 8 }}
        on={{
          view: ({ index }) => {
            setSelected(index);
            emblaApi?.scrollTo(index);
          },
        }}
      />
    </div>
  );
}
