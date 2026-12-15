/**
 * Single source of truth for shipping methods and prices (in poisha).
 * Imported by both the checkout form and server-side quote/order code.
 */
export const SHIPPING_METHOD_IDS = ["inside_ctg", "outside_ctg"] as const;

export type ShippingMethod = (typeof SHIPPING_METHOD_IDS)[number];

export const SHIPPING_METHODS: ReadonlyArray<{
  id: ShippingMethod;
  label: string;
  feeMinor: number;
}> = [
  { id: "inside_ctg", label: "Inside CTG", feeMinor: 8000 },
  { id: "outside_ctg", label: "Outside CTG", feeMinor: 13000 },
];

const SHIPPING_BY_ID = new Map(SHIPPING_METHODS.map((method) => [method.id, method]));

export function shippingFeeMinor(method: ShippingMethod): number {
  const entry = SHIPPING_BY_ID.get(method);
  if (!entry) throw new Error(`Unknown shipping method: ${method}`);
  return entry.feeMinor;
}

export function shippingMethodLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  return SHIPPING_BY_ID.get(method as ShippingMethod)?.label ?? null;
}

const CHATTOGRAM_CITY = /(chattogram|chittagong|\bctg\b|চট্টগ্রাম)/i;

export function isChattogramCity(city: string): boolean {
  return CHATTOGRAM_CITY.test(city.trim());
}

/** City text clearly inside Chattogram → inside_ctg, anything else → outside_ctg. */
export function inferShippingMethodFromCity(city: string): ShippingMethod {
  return isChattogramCity(city) ? "inside_ctg" : "outside_ctg";
}

/**
 * True when the customer's chosen method disagrees with what their free-text
 * city implies. Used by staff during the confirmation call; never blocks an order.
 */
export function hasCityShippingMismatch(city: string, method: ShippingMethod): boolean {
  if (!city.trim()) return false;
  return inferShippingMethodFromCity(city) !== method;
}
