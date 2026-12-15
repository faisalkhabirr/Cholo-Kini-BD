/**
 * Single-variant products are stored with the title "Default". Customers should
 * never see that placeholder in emails, carts or order pages.
 */
export function displayVariantTitle(title: string | null | undefined): string | null {
  if (!title) return null;
  const trimmed = title.trim();
  if (!trimmed || /^default$/i.test(trimmed)) return null;
  return trimmed;
}
