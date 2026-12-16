"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MAX_IMAGES,
  createPendingImage,
  validateImageCandidate,
  type PendingImage,
} from "./image-upload";

export function usePendingImages() {
  const [pendingImages, setPendingImages] = useState<PendingImage[]>([]);
  const pendingRef = useRef<PendingImage[]>([]);
  const urlsRef = useRef<Map<string, string>>(new Map());

  const commit = useCallback((updater: (previous: PendingImage[]) => PendingImage[]) => {
    const next = updater(pendingRef.current);
    pendingRef.current = next;
    setPendingImages(next);
  }, []);

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const revokeUrl = useCallback((id: string) => {
    const url = urlsRef.current.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      urlsRef.current.delete(id);
    }
  }, []);

  const addFiles = useCallback(
    (files: File[], existingCount: number): { accepted: number; rejected: string[] } => {
      let slots = MAX_IMAGES - existingCount - pendingRef.current.length;
      const accepted: PendingImage[] = [];
      const rejected: string[] = [];
      for (const file of files) {
        const error = validateImageCandidate(file, slots);
        if (error) {
          rejected.push(error);
          continue;
        }
        const pending = createPendingImage(file);
        urlsRef.current.set(pending.id, pending.previewUrl);
        accepted.push(pending);
        slots -= 1;
      }
      if (accepted.length > 0) {
        commit((previous) => [...previous, ...accepted]);
      }
      return { accepted: accepted.length, rejected };
    },
    [commit],
  );

  const updatePending = useCallback(
    (id: string, patch: Partial<Pick<PendingImage, "status" | "progress" | "error">>) => {
      commit((previous) =>
        previous.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [commit],
  );

  const removePending = useCallback(
    (id: string) => {
      revokeUrl(id);
      commit((previous) => previous.filter((item) => item.id !== id));
    },
    [commit, revokeUrl],
  );

  const makeCover = useCallback(
    (id: string) => {
      commit((previous) => {
        const target = previous.find((item) => item.id === id);
        if (!target) return previous;
        return [target, ...previous.filter((item) => item.id !== id)];
      });
    },
    [commit],
  );

  const clearPending = useCallback(() => {
    for (const url of urlsRef.current.values()) URL.revokeObjectURL(url);
    urlsRef.current.clear();
    commit(() => []);
  }, [commit]);

  return {
    pendingImages,
    pendingRef,
    addFiles,
    updatePending,
    removePending,
    makeCover,
    clearPending,
  };
}
