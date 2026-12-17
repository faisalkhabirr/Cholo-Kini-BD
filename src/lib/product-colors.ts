export type ProductColorOption = {
  name: string;
  swatchClass: string;
};

export const PRODUCT_COLOR_PALETTE: ReadonlyArray<ProductColorOption> = [
  { name: "Black", swatchClass: "bg-neutral-950" },
  { name: "White", swatchClass: "bg-white" },
  { name: "Gray", swatchClass: "bg-neutral-400" },
  { name: "Silver", swatchClass: "bg-neutral-300" },
  { name: "Navy", swatchClass: "bg-blue-950" },
  { name: "Blue", swatchClass: "bg-blue-600" },
  { name: "Sky Blue", swatchClass: "bg-sky-400" },
  { name: "Red", swatchClass: "bg-red-600" },
  { name: "Maroon", swatchClass: "bg-rose-900" },
  { name: "Green", swatchClass: "bg-green-700" },
  { name: "Olive", swatchClass: "bg-lime-800" },
  { name: "Brown", swatchClass: "bg-amber-900" },
  { name: "Beige", swatchClass: "bg-stone-200" },
  { name: "Pink", swatchClass: "bg-pink-400" },
  { name: "Yellow", swatchClass: "bg-yellow-400" },
  { name: "Purple", swatchClass: "bg-purple-700" },
  { name: "Orange", swatchClass: "bg-orange-500" },
];

export const MAX_COLOR_NAME_LENGTH = 40;

export function normalizeColorName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function colorSwatchClass(name: string | null | undefined): string {
  const normalized = normalizeColorName(name ?? "").toLowerCase();
  return (
    PRODUCT_COLOR_PALETTE.find(
      (color) => color.name.toLowerCase() === normalized,
    )?.swatchClass ?? "bg-stone-300"
  );
}

export function isPresetColor(name: string): boolean {
  const normalized = normalizeColorName(name).toLowerCase();
  return PRODUCT_COLOR_PALETTE.some(
    (color) => color.name.toLowerCase() === normalized,
  );
}

export function validateCustomColorName(
  raw: string,
  selected: ReadonlyArray<string>,
):
  | { ok: true; value: string }
  | { ok: false; message: string } {
  const value = normalizeColorName(raw);
  if (!value) {
    return { ok: false, message: "Enter a color name." };
  }
  if (value.length > MAX_COLOR_NAME_LENGTH) {
    return {
      ok: false,
      message: `Color name must be ${MAX_COLOR_NAME_LENGTH} characters or fewer.`,
    };
  }
  const preset = PRODUCT_COLOR_PALETTE.find(
    (color) => color.name.toLowerCase() === value.toLowerCase(),
  );
  const canonical = preset ? preset.name : value;
  if (
    selected.some(
      (color) => normalizeColorName(color).toLowerCase() === canonical.toLowerCase(),
    )
  ) {
    return { ok: false, message: "That color is already selected." };
  }
  return { ok: true, value: canonical };
}
