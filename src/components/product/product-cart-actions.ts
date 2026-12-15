"use client";

import { useCartStore } from "@/components/cart/cart-store";
import { trackClientEvent } from "@/lib/analytics-client";
import type {
  PublicProductDetail,
  PublicProductSummary,
} from "@/modules/catalog/public";

export type AddToCartResult =
  | { ok: true; name: string }
  | { ok: false; message: string };

export type CartLineInput = {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  variantTitle: string;
  priceMinor: number;
  imageUrl: string | null;
  sku: string;
};

/**
 * Shared add-to-cart path for the product page, quick add on product cards and
 * related-product buttons. Keeps cart state and analytics in one place.
 */
export function addLineToCart(line: CartLineInput, qty = 1): AddToCartResult {
  useCartStore.getState().addItem(
    {
      variantId: line.variantId,
      productId: line.productId,
      productSlug: line.productSlug,
      name: line.name,
      variantTitle: line.variantTitle,
      priceMinor: line.priceMinor,
      imageUrl: line.imageUrl,
    },
    qty,
  );

  trackClientEvent("add_to_cart", "AddToCart", {
    currency: "BDT",
    value: (line.priceMinor * qty) / 100,
    content_ids: [line.sku],
    content_type: "product",
    items: [
      {
        item_id: line.sku,
        item_name: line.name,
        item_variant: line.variantTitle,
        price: line.priceMinor / 100,
        quantity: qty,
      },
    ],
  });

  return { ok: true, name: line.name };
}

export function addProductDetailToCart(
  product: PublicProductDetail,
  qty = 1,
): AddToCartResult {
  const variant =
    product.variants.find((item) => item.inStock) ?? product.variants[0];

  if (!variant || !variant.inStock) {
    return { ok: false, message: "This product is out of stock." };
  }

  const image =
    product.images.find((item) => item.variantId === variant.id) ??
    product.images[0];

  return addLineToCart(
    {
      variantId: variant.id,
      productId: product.id,
      productSlug: product.slug,
      name: product.name,
      variantTitle: variant.title,
      priceMinor: variant.priceMinor,
      imageUrl: image?.thumbUrl ?? null,
      sku: variant.sku,
    },
    qty,
  );
}

/** Quick add from product cards; only valid when the card carries a single variant. */
export function addSummaryProductToCart(
  product: PublicProductSummary,
  qty = 1,
): AddToCartResult {
  if (!product.inStock) {
    return { ok: false, message: "This product is out of stock." };
  }
  if (!product.quickAdd) {
    return { ok: false, message: "Choose an option on the product page." };
  }
  return addLineToCart(
    {
      variantId: product.quickAdd.variantId,
      productId: product.id,
      productSlug: product.slug,
      name: product.name,
      variantTitle: product.quickAdd.variantTitle,
      priceMinor: product.quickAdd.priceMinor,
      imageUrl: product.imageUrl,
      sku: product.quickAdd.sku,
    },
    qty,
  );
}

export async function addProductToCart(
  slug: string,
  qty = 1,
): Promise<AddToCartResult> {
  try {
    const response = await fetch(`/api/v1/products/${slug}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      return {
        ok: false,
        message: "Could not load this product. Please try again.",
      };
    }
    const body = (await response.json()) as {
      data?: PublicProductDetail;
    };
    if (!body.data) {
      return {
        ok: false,
        message: "Could not load this product. Please try again.",
      };
    }
    return addProductDetailToCart(body.data, qty);
  } catch {
    return {
      ok: false,
      message: "Could not add this product. Please try again.",
    };
  }
}
