"use client";

import { useEffect, useState } from "react";

/**
 * Returns how many pixels the on-screen keyboard (visual viewport) covers at
 * the bottom of the layout viewport so fixed action bars can lift above it.
 */
export function useKeyboardOffset(): number {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const covered = Math.max(
          0,
          window.innerHeight - viewport.height - viewport.offsetTop,
        );
        setOffset(Math.round(covered));
      });
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return offset;
}
