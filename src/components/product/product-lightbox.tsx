"use client";

import Lightbox from "yet-another-react-lightbox";
import Thumbnails from "yet-another-react-lightbox/plugins/thumbnails";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";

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
      on={{
        view: ({ index: nextIndex }) => onView(nextIndex),
      }}
    />
  );
}
