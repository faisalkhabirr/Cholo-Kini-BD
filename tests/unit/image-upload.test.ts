import { describe, expect, it } from "vitest";
import {
  IMAGE_UPLOAD_TIMEOUT_MS,
  MAX_IMAGE_BYTES,
  formatBytes,
  validateImageCandidate,
} from "@/components/admin/image-upload";

describe("admin image upload validation", () => {
  it("accepts JPEG/PNG/WebP within the size and slot limits", () => {
    expect(
      validateImageCandidate(
        { name: "phone.jpg", type: "image/jpeg", size: MAX_IMAGE_BYTES },
        1,
      ),
    ).toBeNull();
    expect(
      validateImageCandidate({ name: "shot.webp", type: "image/webp", size: 1024 }, 1),
    ).toBeNull();
  });

  it("rejects unsupported types, empty, oversized and over-limit files", () => {
    expect(
      validateImageCandidate({ name: "a.svg", type: "image/svg+xml", size: 100 }, 1),
    ).toContain("only JPEG");
    expect(
      validateImageCandidate({ name: "empty.png", type: "image/png", size: 0 }, 1),
    ).toContain("empty");
    expect(
      validateImageCandidate(
        { name: "huge.jpg", type: "image/jpeg", size: MAX_IMAGE_BYTES + 1 },
        1,
      ),
    ).toContain("larger than 8 MB");
    expect(
      validateImageCandidate({ name: "ok.png", type: "image/png", size: 100 }, 0),
    ).toContain("at most 10 images");
  });

  it("allows slow phone uploads up to two minutes", () => {
    expect(IMAGE_UPLOAD_TIMEOUT_MS).toBeGreaterThanOrEqual(120_000);
  });

  it("formats byte sizes for display", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(6 * 1024 * 1024)).toBe("6.0 MB");
  });
});
