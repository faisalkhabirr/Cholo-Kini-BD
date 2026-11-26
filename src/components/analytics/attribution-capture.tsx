"use client";

import { useEffect } from "react";
import {
  parseAttribution,
  saveAttributionIfEmpty,
} from "@/lib/attribution";

export function AttributionCapture() {
  useEffect(() => {
    const attribution = parseAttribution(window.location.search);
    if (attribution) saveAttributionIfEmpty(attribution);
  }, []);

  return null;
}
