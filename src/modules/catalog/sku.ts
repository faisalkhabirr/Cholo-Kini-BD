import { randomBytes } from "node:crypto";

const MAX_STEM_LENGTH = 28;

/** Turns a slug into a readable uppercase SKU stem, with a safe fallback. */
export function skuStem(slug: string): string {
  const stem = slug
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_STEM_LENGTH)
    .replace(/-+$/g, "");
  return stem || "ITEM";
}

/**
 * Readable internal SKU, e.g. TC-PRESTIGE-KETTLE-A1B2C3. Callers must retry on
 * collision and must never rewrite an existing variant SKU.
 */
export function generateSku(
  slug: string,
  suffix: string = randomBytes(3).toString("hex").toUpperCase(),
): string {
  return `TC-${skuStem(slug)}-${suffix}`;
}
