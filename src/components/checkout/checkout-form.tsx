"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { cartSubtotal, useCartStore } from "@/components/cart/cart-store";
import { ProductImage } from "@/components/product/product-image";
import { BanknoteIcon } from "@/components/ui/icons";
import { trackClientEvent } from "@/lib/analytics-client";
import { currentAttribution } from "@/lib/attribution";
import {
  clearCheckoutInfo,
  loadCheckoutInfo,
  saveCheckoutInfo,
} from "@/lib/checkout-info";
import { getConsent } from "@/lib/consent";
import { formatBdt } from "@/lib/money";
import { SHIPPING_METHODS, inferShippingMethodFromCity } from "@/lib/shipping";
import { displayVariantTitle } from "@/lib/variant-title";
import {
  checkoutFormSchema,
  type CheckoutFormValues,
} from "@/modules/checkout/schemas";
import type { CheckoutQuote } from "@/modules/checkout/service";
import { CheckoutTurnstile } from "./checkout-turnstile";

type LoadState = "idle" | "loading" | "ready" | "error";

const fieldClass =
  "mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base outline-none focus:border-accent aria-[invalid=true]:border-danger sm:text-sm";

export function CheckoutForm() {
  const router = useRouter();
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state.hasHydrated);
  const clearCart = useCartStore((state) => state.clear);

  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteState, setQuoteState] = useState<LoadState>("idle");
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteReload, setQuoteReload] = useState(0);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [saveInfo, setSaveInfo] = useState(false);
  const shippingTouchedRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const checkoutTracked = useRef(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(checkoutFormSchema),
    mode: "onTouched",
    defaultValues: {
      name: "",
      email: "",
      addressLine: "",
      city: "",
      postcode: "",
      phone: "",
      shippingMethod: "" as CheckoutFormValues["shippingMethod"],
      note: "",
    },
  });

  const shippingMethod = watch("shippingMethod");
  const city = watch("city");

  // Prefill saved delivery details (localStorage only; email is never stored).
  useEffect(() => {
    const saved = loadCheckoutInfo();
    if (!saved) return;
    setValue("addressLine", saved.addressLine);
    setValue("city", saved.city);
    setValue("postcode", saved.postcode);
    setValue("phone", saved.phone);
    setSaveInfo(true);
  }, [setValue]);

  // Preselect the shipping method from the city until the customer chooses manually.
  useEffect(() => {
    if (shippingTouchedRef.current) return;
    const next = city.trim() ? inferShippingMethodFromCity(city) : "";
    setValue("shippingMethod", next as CheckoutFormValues["shippingMethod"], {
      shouldValidate: false,
    });
  }, [city, setValue]);

  useEffect(() => {
    if (!hasHydrated) return;
    if (items.length === 0) {
      setQuote(null);
      setQuoteState("idle");
      return;
    }

    const controller = new AbortController();
    setQuote(null);
    setQuoteState("loading");
    setQuoteError(null);

    void (async () => {
      try {
        const response = await fetch("/api/v1/checkout/quote", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            items: items.map((item) => ({
              variantId: item.variantId,
              qty: item.qty,
            })),
            shippingMethod: shippingMethod || null,
          }),
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await response.json()) as {
          data?: CheckoutQuote;
          detail?: string;
        };
        if (!response.ok || !body.data) {
          throw new Error(body.detail ?? "Could not calculate delivery.");
        }
        setQuote(body.data);
        setQuoteState("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        setQuote(null);
        setQuoteState("error");
        setQuoteError(
          error instanceof Error ? error.message : "Could not calculate delivery.",
        );
      }
    })();

    return () => controller.abort();
  }, [hasHydrated, items, shippingMethod, quoteReload]);

  useEffect(() => {
    if (!hasHydrated || items.length === 0 || checkoutTracked.current) return;
    checkoutTracked.current = true;

    trackClientEvent("begin_checkout", "InitiateCheckout", {
      currency: "BDT",
      value: cartSubtotal(items) / 100,
      num_items: items.reduce((sum, item) => sum + item.qty, 0),
      content_ids: items.map((item) => item.variantId),
      content_type: "product",
    });
  }, [hasHydrated, items]);

  async function onSubmit(values: CheckoutFormValues) {
    if (!turnstileToken || quoteState !== "ready" || !values.shippingMethod) return;

    setOrderError(null);
    const idempotencyKey = idempotencyKeyRef.current ?? crypto.randomUUID();
    idempotencyKeyRef.current = idempotencyKey;

    const attribution = currentAttribution();
    const consent = getConsent();
    const hasAttribution = Boolean(
      attribution?.utmSource ||
        attribution?.utmMedium ||
        attribution?.utmCampaign ||
        attribution?.utmContent ||
        attribution?.utmTerm ||
        attribution?.fbclid,
    );

    try {
      const response = await fetch("/api/v1/checkout/order", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          items: items.map((item) => ({
            variantId: item.variantId,
            qty: item.qty,
          })),
          customer: {
            name: values.name,
            phone: values.phone,
            email: values.email,
          },
          address: {
            addressLine: values.addressLine,
            city: values.city,
            postcode: values.postcode || undefined,
          },
          shippingMethod: values.shippingMethod,
          note: values.note || undefined,
          turnstileToken,
          attribution:
            hasAttribution && attribution
              ? {
                  utmSource: attribution.utmSource,
                  utmMedium: attribution.utmMedium,
                  utmCampaign: attribution.utmCampaign,
                  utmContent: attribution.utmContent,
                  utmTerm: attribution.utmTerm,
                  fbclid: attribution.fbclid,
                }
              : undefined,
          consent: {
            analytics: consent?.analytics ?? false,
            marketing: consent?.marketing ?? false,
          },
        }),
      });

      const body = (await response.json()) as {
        data?: { orderNumber: string; redirectTo?: string };
        detail?: string;
        code?: string;
      };

      if (!response.ok || !body.data) {
        setOrderError(body.detail ?? "Could not place the order. Please try again.");
        if (response.status < 500) idempotencyKeyRef.current = null;
        if (body.code === "OUT_OF_STOCK" || body.code === "CART_ITEM_UNAVAILABLE") {
          setQuoteReload((value) => value + 1);
        }
        return;
      }

      if (saveInfo) {
        saveCheckoutInfo({
          addressLine: values.addressLine,
          city: values.city,
          postcode: values.postcode ?? "",
          phone: values.phone,
        });
      } else {
        clearCheckoutInfo();
      }

      clearCart();
      router.push(
        body.data.redirectTo ??
          `/order/${encodeURIComponent(body.data.orderNumber)}`,
      );
    } catch {
      setOrderError(
        "Network error. Your cart is safe. Check your connection and try again.",
      );
    }
  }

  if (!hasHydrated) {
    return (
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_380px]" aria-busy="true">
        <div className="h-96 animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mt-10 rounded-2xl border border-line bg-surface px-6 py-14 text-center">
        <p className="font-display text-3xl">Nothing to check out</p>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-ink/60">
          Your cart is empty. Add a product and come back — your cart stays on this
          device.
        </p>
        <Link
          href="/shop"
          className="mt-6 inline-flex h-12 items-center justify-center rounded-full bg-ink px-7 text-sm font-medium text-paper"
        >
          Shop all products
        </Link>
      </div>
    );
  }

  const quoteLines = new Map(quote?.lines.map((line) => [line.variantId, line]) ?? []);
  const displayLines = items.map((item) => {
    const line = quoteLines.get(item.variantId);
    return {
      variantId: item.variantId,
      productSlug: line?.productSlug ?? item.productSlug,
      name: line?.productName ?? item.name,
      variantTitle: line?.variantTitle ?? item.variantTitle,
      unitPriceMinor: line?.unitPriceMinor ?? item.priceMinor,
      qty: line?.qty ?? item.qty,
      lineTotalMinor: line?.lineTotalMinor ?? item.priceMinor * item.qty,
      inStock: line?.inStock ?? true,
      imageUrl: item.imageUrl,
    };
  });

  const subtotal =
    quote?.subtotalMinor ??
    displayLines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
  const hasOutOfStock = displayLines.some((line) => !line.inStock);
  const quoteBlocksSubmit = quoteState === "error" || hasOutOfStock;
  const turnstileTestBypass =
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_TURNSTILE_TEST_BYPASS === "1";
  const turnstileConfigured =
    Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) || turnstileTestBypass;
  const turnstileBlocksSubmit = !turnstileConfigured || !turnstileToken;
  const quoteNotReady = quoteState !== "ready";
  const shippingBlocked = !shippingMethod;

  return (
    <div className="mt-6">
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="grid gap-10 lg:grid-cols-[1fr_380px]"
      >
        <div className="order-2 space-y-8 lg:order-1">
          <section aria-labelledby="contact-heading">
            <h2 id="contact-heading" className="font-display text-2xl">
              Contact
            </h2>
            <p className="mt-1 text-sm text-ink/60">
              We send your order confirmation to this email.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="name" className="text-sm font-medium">
                  Full name
                </label>
                <input
                  id="name"
                  autoComplete="name"
                  {...register("name")}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "name-error" : undefined}
                  className={fieldClass}
                />
                {errors.name ? (
                  <p id="name-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.name.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="email" className="text-sm font-medium">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  {...register("email")}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  className={fieldClass}
                />
                {errors.email ? (
                  <p id="email-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section aria-labelledby="address-heading">
            <h2 id="address-heading" className="font-display text-2xl">
              Delivery address
            </h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label htmlFor="addressLine" className="text-sm font-medium">
                  Address
                </label>
                <input
                  id="addressLine"
                  autoComplete="street-address"
                  {...register("addressLine")}
                  aria-invalid={Boolean(errors.addressLine)}
                  aria-describedby={errors.addressLine ? "addressLine-error" : undefined}
                  className={fieldClass}
                />
                {errors.addressLine ? (
                  <p id="addressLine-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.addressLine.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="city" className="text-sm font-medium">
                  City
                </label>
                <input
                  id="city"
                  autoComplete="address-level2"
                  {...register("city")}
                  aria-invalid={Boolean(errors.city)}
                  aria-describedby={errors.city ? "city-error" : undefined}
                  className={fieldClass}
                />
                {errors.city ? (
                  <p id="city-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.city.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="postcode" className="text-sm font-medium">
                  Postal code <span className="font-normal text-ink/60">(optional)</span>
                </label>
                <input
                  id="postcode"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  {...register("postcode")}
                  aria-invalid={Boolean(errors.postcode)}
                  aria-describedby={errors.postcode ? "postcode-error" : undefined}
                  className={fieldClass}
                />
                {errors.postcode ? (
                  <p id="postcode-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.postcode.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="phone" className="text-sm font-medium">
                  Phone
                </label>
                <input
                  id="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="01XXXXXXXXX"
                  {...register("phone")}
                  aria-invalid={Boolean(errors.phone)}
                  aria-describedby={errors.phone ? "phone-error" : "phone-hint"}
                  className={fieldClass}
                />
                <p id="phone-hint" className="mt-1 text-xs text-ink/60">
                  We call this number to confirm every order.
                </p>
                {errors.phone ? (
                  <p id="phone-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.phone.message}
                  </p>
                ) : null}
              </div>
            </div>

            <label className="mt-4 flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={saveInfo}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setSaveInfo(checked);
                  if (!checked) clearCheckoutInfo();
                }}
                className="h-4 w-4 accent-ink"
              />
              Save this information for next time
            </label>
            <p className="mt-1 text-xs text-ink/60">
              Saved only in this browser. Your email is never saved.
            </p>
          </section>

          <section aria-labelledby="shipping-heading">
            <h2 id="shipping-heading" className="font-display text-2xl">
              Shipping method
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-labelledby="shipping-heading">
              {SHIPPING_METHODS.map((method) => {
                const selected = shippingMethod === method.id;
                return (
                  <label
                    key={method.id}
                    className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-sm ${
                      selected ? "border-ink bg-surface" : "border-line bg-surface"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="radio"
                        value={method.id}
                        {...register("shippingMethod", {
                          onChange: () => {
                            shippingTouchedRef.current = true;
                          },
                        })}
                        className="h-4 w-4 accent-ink"
                      />
                      <span className="font-medium">{method.label}</span>
                    </span>
                    <span>{formatBdt(method.feeMinor)}</span>
                  </label>
                );
              })}
            </div>
            {errors.shippingMethod ? (
              <p role="alert" className="mt-2 text-xs text-danger">
                {errors.shippingMethod.message}
              </p>
            ) : null}
          </section>

          <section aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="font-display text-2xl">
              Payment
            </h2>
            <div className="mt-4 flex items-start gap-3 rounded-xl border-2 border-ink bg-surface p-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/40 text-accent">
                <BanknoteIcon className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-medium">Cash on Delivery</p>
                <p className="mt-1 text-sm leading-6 text-ink/60">
                  Pay the courier when the parcel arrives. Please keep the exact amount
                  ready.
                </p>
              </div>
            </div>
          </section>

          <section aria-labelledby="note-heading">
            <h2 id="note-heading" className="font-display text-2xl">
              Order note <span className="font-sans text-base text-ink/60">(optional)</span>
            </h2>
            <label htmlFor="note" className="sr-only">
              Order note
            </label>
            <textarea
              id="note"
              rows={3}
              placeholder="Delivery instructions, preferred call time…"
              {...register("note")}
              aria-invalid={Boolean(errors.note)}
              aria-describedby={errors.note ? "note-error" : undefined}
              className="mt-3 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-base outline-none focus:border-accent aria-[invalid=true]:border-danger sm:text-sm"
            />
            {errors.note ? (
              <p id="note-error" role="alert" className="mt-1 text-xs text-danger">
                {errors.note.message}
              </p>
            ) : null}
          </section>

          <section aria-labelledby="bot-heading">
            <h2 id="bot-heading" className="text-sm font-medium">
              Security check
            </h2>
            <div className="mt-3">
              <CheckoutTurnstile onToken={setTurnstileToken} />
            </div>
          </section>

          <div className="sticky bottom-0 -mx-4 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <button
              type="submit"
              disabled={
                isSubmitting ||
                quoteBlocksSubmit ||
                quoteNotReady ||
                turnstileBlocksSubmit ||
                shippingBlocked
              }
              className="flex h-12 w-full items-center justify-center rounded-full bg-ink text-sm font-medium text-paper disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting
                ? "Placing order…"
                : quote?.totalMinor !== null && quote?.totalMinor !== undefined
                  ? `Place order · ${formatBdt(quote.totalMinor)}`
                  : "Place order"}
            </button>
            <p className="mt-2 text-center text-xs text-ink/60 lg:text-left">
              {quoteBlocksSubmit
                ? "Resolve the cart issue above to continue."
                : shippingBlocked
                  ? "Choose a shipping method to continue."
                  : quoteNotReady
                    ? "Calculating delivery…"
                    : !turnstileConfigured
                      ? "Bot protection is not configured; ordering is disabled."
                      : !turnstileToken
                        ? "Complete the bot check to place the order."
                        : "Cash on Delivery. We call before dispatch."}
            </p>
            {orderError ? (
              <p
                role="alert"
                className="mt-3 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs leading-5 text-danger"
              >
                {orderError}
              </p>
            ) : null}
          </div>
        </div>

        <aside className="order-1 h-fit rounded-2xl border border-line bg-surface p-5 lg:order-2 lg:sticky lg:top-24">
          <h2 className="font-display text-2xl">Order summary</h2>

          <ul className="mt-4 divide-y divide-line">
            {displayLines.map((line) => (
              <li key={line.variantId} className="flex gap-3 py-3">
                <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-sand">
                  {line.imageUrl ? (
                    <ProductImage
                      src={line.imageUrl}
                      alt={line.name}
                      width={400}
                      height={500}
                      sizes="64px"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <span className="font-display text-xl text-ink/60">
                        {line.name.slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <span className="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-bl-lg bg-ink px-1 text-[11px] text-paper">
                    {line.qty}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium">{line.name}</p>
                  {displayVariantTitle(line.variantTitle) ? (
                    <p className="mt-0.5 text-xs text-ink/60">
                      {displayVariantTitle(line.variantTitle)}
                    </p>
                  ) : null}
                  {!line.inStock ? (
                    <p className="mt-1 text-xs font-medium text-danger">
                      Out of stock — remove from cart
                    </p>
                  ) : null}
                </div>
                <p className="shrink-0 text-sm">{formatBdt(line.lineTotalMinor)}</p>
              </li>
            ))}
          </ul>

          <div className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex items-baseline justify-between">
              <span>Subtotal</span>
              <span>{formatBdt(subtotal)}</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span>Delivery{quote?.delivery ? ` (${quote.delivery.label})` : ""}</span>
              <span>
                {quoteState === "loading"
                  ? "Calculating…"
                  : !quote?.delivery
                    ? "Select a shipping method"
                    : formatBdt(quote.delivery.feeMinor)}
              </span>
            </div>
            <div className="flex items-baseline justify-between border-t border-line pt-2 text-base font-medium">
              <span>Total</span>
              <span>
                {quote?.totalMinor === null || quote === null
                  ? "—"
                  : formatBdt(quote.totalMinor)}
              </span>
            </div>
            <p className="text-xs text-ink/60">
              Final prices and delivery are confirmed on this page before you place
              the order.
            </p>
          </div>

          {quoteState === "error" ? (
            <div role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs leading-5 text-danger">
              {quoteError}
              <button
                type="button"
                onClick={() => setQuoteReload((value) => value + 1)}
                className="ml-2 inline-flex min-h-11 items-center underline"
              >
                Retry
              </button>
            </div>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink/60">
            <Link href="/cart" className="inline-flex min-h-11 items-center underline">
              Edit cart
            </Link>
            <Link href="/shop" className="inline-flex min-h-11 items-center underline">
              Continue shopping
            </Link>
          </div>
        </aside>
      </form>
    </div>
  );
}
