"use client";

import Lightbox from "yet-another-react-lightbox";
import Thumbnails from "yet-another-react-lightbox/plugins/thumbnails";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/plugins/thumbnails.css";
import "yet-another-react-lightbox/styles.css";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/ui/icons";

type LightboxImage = {
  id: string;
  zoomUrl: string;
  alt: string;
};

export function ProductLightbox({
  open,
  index,
  images,
  productName,
  onClose,
  onView,
}: {
  open: boolean;
  index: number;
  images: LightboxImage[];
  productName: string;
  onClose: () => void;
  onView: (index: number) => void;
}) {
  return (
    <Lightbox
      className="product-lightbox"
      open={open}
      close={onClose}
      index={index}
      slides={images.map((image) => ({
        src: image.zoomUrl,
        alt: image.alt || productName,
      }))}
      plugins={[Zoom, Thumbnails]}
      zoom={{ maxZoomPixelRatio: 3 }}
      thumbnails={{ width: 96, height: 120, border: 0, borderRadius: 8 }}
      styles={{
        container: {
          backgroundColor: "rgba(12, 16, 20, 0.34)",
          WebkitBackdropFilter: "blur(18px) saturate(1.15)",
          backdropFilter: "blur(18px) saturate(1.15)",
        },
      }}
      render={{
        iconPrev: () => <ChevronLeftIcon className="h-6 w-6" />,
        iconNext: () => <ChevronRightIcon className="h-6 w-6" />,
        iconClose: () => <CloseIcon className="h-6 w-6" />,
        iconZoomIn: () => <ZoomInIcon className="h-6 w-6" />,
        iconZoomOut: () => <ZoomOutIcon className="h-6 w-6" />,
      }}
      on={{
        view: ({ index: nextIndex }) => onView(nextIndex),
      }}
    />
  );
}
