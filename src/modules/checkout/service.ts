import { getPublicCheckoutVariants } from "@/modules/catalog/public";
import { getDeliveryRate } from "@/modules/delivery/service";
import { CheckoutError } from "./errors";
import { MAX_QTY_PER_ITEM, type QuoteRequest } from "./schemas";

export type CheckoutQuoteLine = {
  variantId: string;
  productId: string;
  productSlug: string;
  productName: string;
  variantTitle: string;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
  inStock: boolean;
};

export type CheckoutQuote = {
  lines: CheckoutQuoteLine[];
  subtotalMinor: number;
  delivery: {
    districtId: string;
    feeMinor: number;
    freeOverMinor: number | null;
  } | null;
  deliveryFeeMinor: number | null;
  totalMinor: number | null;
};

/**
 * Read-only price and delivery quote. Order creation and stock reservation
 * belong to the transactional checkout API (WP8).
 */
export async function getCheckoutQuote(input: QuoteRequest): Promise<CheckoutQuote> {
  const qtyByVariant = new Map<string, number>();

  for (const line of input.items) {
    const qty = (qtyByVariant.get(line.variantId) ?? 0) + line.qty;
    if (qty > MAX_QTY_PER_ITEM) {
      throw new CheckoutError(
        "CART_QTY_LIMIT",
        400,
        `The maximum quantity for one item is ${MAX_QTY_PER_ITEM}.`,
      );
    }
    qtyByVariant.set(line.variantId, qty);
  }

  const variantIds = [...qtyByVariant.keys()];
  const rows = await getPublicCheckoutVariants(variantIds);
  const byId = new Map(rows.map((row) => [row.variantId, row]));
  if (rows.length !== variantIds.length) {
    throw new CheckoutError(
      "CART_ITEM_UNAVAILABLE",
      400,
      "One or more items are no longer available. Remove them and try again.",
    );
  }

  const lines = variantIds.map((variantId) => {
    const row = byId.get(variantId)!;
    const qty = qtyByVariant.get(variantId)!;
    return {
      variantId,
      productId: row.productId,
      productSlug: row.productSlug,
      productName: row.productName,
      variantTitle: row.variantTitle,
      unitPriceMinor: row.unitPriceMinor,
      qty,
      lineTotalMinor: row.unitPriceMinor * qty,
      inStock: row.inStock,
    };
  });

  const subtotalMinor = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);

  let delivery: CheckoutQuote["delivery"] = null;
  if (input.districtId) {
    const rate = await getDeliveryRate(input.districtId);

    if (!rate) {
      throw new CheckoutError(
        "DELIVERY_UNAVAILABLE",
        400,
        "Delivery is not available in this district yet.",
      );
    }

    const feeMinor =
      rate.freeOverMinor !== null && subtotalMinor >= rate.freeOverMinor
        ? 0
        : rate.feeMinor;

    delivery = {
      districtId: input.districtId,
      feeMinor,
      freeOverMinor: rate.freeOverMinor,
    };
  }

  const deliveryFeeMinor = delivery ? delivery.feeMinor : null;

  return {
    lines,
    subtotalMinor,
    delivery,
    deliveryFeeMinor,
    totalMinor: deliveryFeeMinor === null ? null : subtotalMinor + deliveryFeeMinor,
  };
}
