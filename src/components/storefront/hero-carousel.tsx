"use client";

import Autoplay from "embla-carousel-autoplay";
import useEmblaCarousel from "embla-carousel-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Banner = {
  id: string;
  title: string;
  subtitle: string | null;
  imageKey: string;
  mobileImageKey: string | null;
  href: string;
};

const TONES = [
  "from-[#EAE3D6] via-[#F6F2EA] to-[#D9E0D8]",
  "from-[#E8DDD2] via-[#F4EDE6] to-[#E3D8CB]",
  "from-[#DDE4DE] via-[#EEF2EC] to-[#D7DED5]",
];

export function HeroCarousel({ banners }: { banners: Banner[] }) {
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

  if (banners.length === 0) {
    return <StaticHero />;
  }

  return (
    <section
      className="relative overflow-hidden"
      aria-roledescription="carousel"
      aria-label="Featured collections"
      aria-live={playing ? "off" : "polite"}
    >
      <div ref={emblaRef} className="overflow-hidden">
        <div className="flex">
          {banners.map((banner, index) => (
            <div
              key={banner.id}
              className={`min-w-0 flex-[0_0_100%] bg-gradient-to-br ${TONES[index % TONES.length]}`}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${banners.length}`}
            >
              <div className="mx-auto flex min-h-[420px] max-w-6xl flex-col justify-center px-6 py-16 sm:min-h-[500px]">
                <p className="text-xs font-medium uppercase tracking-[0.25em] text-ink/50">
                  Cholo Kini BD
                </p>
                <h1 className="mt-5 max-w-2xl font-display text-4xl leading-[1.05] sm:text-6xl">
                  {banner.title}
                </h1>
                {banner.subtitle ? (
                  <p className="mt-5 max-w-xl text-base leading-7 text-ink/65 sm:text-lg">
                    {banner.subtitle}
                  </p>
                ) : null}
                <div className="mt-8">
                  <Link
                    href={banner.href}
                    className="inline-flex h-12 items-center rounded-full bg-ink px-6 text-sm font-medium text-paper"
                  >
                    Shop now
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute bottom-5 left-0 right-0 flex items-center justify-center gap-2">
        {banners.map((banner, index) => (
          <button
            key={banner.id}
            type="button"
            aria-label={`Go to slide ${index + 1}`}
            aria-current={selected === index}
            onClick={() => emblaApi?.scrollTo(index)}
            className={`flex h-11 min-w-11 items-center justify-center`}
          >
            <span
              className={`h-2.5 rounded-full transition-all ${
                selected === index ? "w-7 bg-ink" : "w-2.5 bg-ink/25"
              }`}
            />
          </button>
        ))}
      </div>

      {!reducedMotion ? (
        <button
          type="button"
          onClick={toggleAutoplay}
          className="absolute bottom-3 right-3 flex h-11 min-w-11 items-center justify-center rounded-full border border-line bg-paper/90 px-3 text-xs"
        >
          {playing ? "Pause" : "Play"}
        </button>
      ) : null}
    </section>
  );
}

function StaticHero() {
  return (
    <section className="bg-gradient-to-br from-[#EAE3D6] via-[#F6F2EA] to-[#D9E0D8]">
      <div className="mx-auto flex min-h-[420px] max-w-6xl flex-col justify-center px-6 py-16 sm:min-h-[500px]">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-ink/50">
          Cholo Kini BD
        </p>
        <h1 className="mt-5 max-w-2xl font-display text-4xl leading-[1.05] sm:text-6xl">
          Imported accessories, delivered across Bangladesh.
        </h1>
        <p className="mt-5 max-w-xl text-base leading-7 text-ink/65 sm:text-lg">
          Cash on Delivery. Phone-confirmed orders. Carefully chosen everyday gear.
        </p>
        <div className="mt-8">
          <Link
            href="/shop"
            className="inline-flex h-12 items-center rounded-full bg-ink px-6 text-sm font-medium text-paper"
          >
            Browse products
          </Link>
        </div>
      </div>
    </section>
  );
}
