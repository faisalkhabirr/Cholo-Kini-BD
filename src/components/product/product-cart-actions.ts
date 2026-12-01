"use client";

import { useCartStore } from "@/components/cart/cart-store";
import { trackClientEvent } from "@/lib/analytics-client";
import type { PublicProductDetail } from "@/modules/catalog/public";

export type AddToCartResult =
  | { ok: true; name: string }
  | { ok: false; message: string };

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

  useCartStore.getState().addItem(
    {
      variantId: variant.id,
      productId: product.id,
      productSlug: product.slug,
      name: product.name,
      variantTitle: variant.title,
      priceMinor: variant.priceMinor,
      imageUrl: image?.thumbUrl ?? null,
    },
    qty,
  );

  trackClientEvent("add_to_cart", "AddToCart", {
    currency: "BDT",
    value: (variant.priceMinor * qty) / 100,
    content_ids: [variant.sku],
    content_type: "product",
    items: [
      {
        item_id: variant.sku,
        item_name: product.name,
        item_variant: variant.title,
        price: variant.priceMinor / 100,
        quantity: qty,
      },
    ],
  });

  return { ok: true, name: product.name };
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
