"use client";

import Autoplay from "embla-carousel-autoplay";
import useEmblaCarousel from "embla-carousel-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type HeroSlide = {
  id: string;
  mobileSrc: string;
  desktopSrc: string;
  alt: string;
  href: string;
};

/**
 * Local hero banner slides. Desktop art (2048×420) is shown from md up; the
 * dedicated mobile art (1080×1200) is shown below md so text stays readable.
 */
const HERO_SLIDES: readonly HeroSlide[] = [
  {
    id: "home-essentials",
    mobileSrc: "/brand/banner1_mobile.png",
    desktopSrc: "/brand/banner1_desktop.png",
    alt: "ThreeCart Home Essentials — kettles and kitchen cleaners imported from China",
    href: "/category/kitchen",
  },
  {
    id: "wellness-at-home",
    mobileSrc: "/brand/banner2_mobile.png",
    desktopSrc: "/brand/banner2_desktop.png",
    alt: "ThreeCart Wellness at Home — massage guns and nebulizers imported from China",
    href: "/category/health-personal",
  },
  {
    id: "everyday-care",
    mobileSrc: "/brand/banner3_mobile.png",
    desktopSrc: "/brand/banner3_desktop.png",
    alt: "ThreeCart Everyday Care — grooming and baby care essentials imported from China",
    href: "/category/grooming",
  },
  {
    id: "mosquito-free-nights",
    mobileSrc: "/brand/banner4_mobile.png",
    desktopSrc: "/brand/banner4_desktop.png",
    alt: "ThreeCart Mosquito-Free Nights — 2-in-1 electric mosquito swatter",
    href: "/category/home-care",
  },
];

export function HeroBannerSlider() {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true }, [
    Autoplay({ delay: 5000, stopOnInteraction: false, stopOnMouseEnter: true }),
  ]);
  const [selected, setSelected] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [playing, setPlaying] = useState(true);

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

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReducedMotion(media.matches);
      if (media.matches) {
        emblaApi?.plugins().autoplay?.stop();
        setPlaying(false);
      }
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [emblaApi]);

  function toggleAutoplay() {
    const autoplay = emblaApi?.plugins().autoplay;
    if (!autoplay) return;
    if (playing) {
      autoplay.stop();
      setPlaying(false);
    } else {
      autoplay.play();
      setPlaying(true);
    }
  }

  const activeSlide = HERO_SLIDES[selected] ?? HERO_SLIDES[0]!;

  return (
    <section
      className="relative bg-ink"
      aria-roledescription="carousel"
      aria-label="Featured collections"
      aria-live={playing ? "off" : "polite"}
    >
      <div ref={emblaRef} className="overflow-hidden">
        <div className="flex">
          {HERO_SLIDES.map((slide, index) => (
            <div
              key={slide.id}
              className="relative min-w-0 flex-[0_0_100%] bg-ink"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${HERO_SLIDES.length}`}
            >
              <div className="relative aspect-[9/10] w-full md:aspect-[2048/420]">
                <Image
                  src={slide.mobileSrc}
                  alt={slide.alt}
                  fill
                  priority={index === 0}
                  quality={85}
                  sizes="(min-width: 768px) 1px, 100vw"
                  className="object-cover md:hidden"
                />
                <Image
                  src={slide.desktopSrc}
                  alt={slide.alt}
                  fill
                  priority={index === 0}
                  quality={85}
                  sizes="(min-width: 768px) 100vw, 1px"
                  className="hidden object-cover md:block"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex min-h-16 items-center justify-between gap-1 bg-ink px-2 py-2 text-paper sm:px-6">
        {reducedMotion ? (
          <span aria-hidden="true" className="h-11 w-11 shrink-0" />
        ) : (
          <button
            type="button"
            onClick={toggleAutoplay}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-paper/25 bg-paper/10 px-2.5 text-xs font-medium text-paper transition-colors hover:bg-paper/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-4"
          >
            {playing ? "Pause" : "Play"}
          </button>
        )}

        <div className="flex flex-1 items-center justify-center">
          {HERO_SLIDES.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              aria-label={`Go to slide ${index + 1}`}
              aria-current={selected === index}
              onClick={() => emblaApi?.scrollTo(index)}
              className="flex h-11 min-w-11 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span
                className={`h-2.5 rounded-full transition-all ${
                  selected === index ? "w-7 bg-brand" : "w-2.5 bg-paper/55"
                }`}
              />
            </button>
          ))}
        </div>

        <Link
          href={activeSlide.href}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-brand px-4 text-sm font-semibold text-ink shadow-sm transition-colors hover:bg-brand/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:px-5"
        >
          Shop now
        </Link>
      </div>
    </section>
  );
}
