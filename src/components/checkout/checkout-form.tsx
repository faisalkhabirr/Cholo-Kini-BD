"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { cartSubtotal, useCartStore } from "@/components/cart/cart-store";
import { ProductImage } from "@/components/product/product-image";
import { trackClientEvent } from "@/lib/analytics-client";
import { currentAttribution } from "@/lib/attribution";
import { getConsent } from "@/lib/consent";
import { formatBdt } from "@/lib/money";
import {
  checkoutFormSchema,
  type CheckoutFormValues,
} from "@/modules/checkout/schemas";
import type { CheckoutQuote } from "@/modules/checkout/service";
import { CheckoutTurnstile } from "./checkout-turnstile";

type GeoOption = { id: string; name: string; bnName: string | null };
type LoadState = "idle" | "loading" | "ready" | "error";

const fieldClass =
  "mt-1.5 h-11 w-full rounded-lg border border-line bg-surface px-3 text-base outline-none focus:border-accent aria-[invalid=true]:border-danger sm:text-sm";

async function fetchGeo(url: string): Promise<GeoOption[]> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load locations.");
  const body = (await response.json()) as { data: GeoOption[] };
  return body.data;
}

export function CheckoutForm() {
  const router = useRouter();
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state.hasHydrated);
  const clearCart = useCartStore((state) => state.clear);

  const [divisions, setDivisions] = useState<GeoOption[]>([]);
  const [districts, setDistricts] = useState<GeoOption[]>([]);
  const [upazilas, setUpazilas] = useState<GeoOption[]>([]);
  const [divisionState, setDivisionState] = useState<LoadState>("loading");
  const [districtState, setDistrictState] = useState<LoadState>("idle");
  const [upazilaState, setUpazilaState] = useState<LoadState>("idle");
  const [geoReload, setGeoReload] = useState(0);

  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteState, setQuoteState] = useState<LoadState>("idle");
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteReload, setQuoteReload] = useState(0);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);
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
      phone: "",
      email: "",
      divisionId: "",
      districtId: "",
      upazilaId: "",
      area: "",
      addressLine: "",
      landmark: "",
      postcode: "",
      note: "",
    },
  });

  const divisionId = watch("divisionId");
  const districtId = watch("districtId");

  useEffect(() => {
    let cancelled = false;
    setDivisionState("loading");
    fetchGeo("/api/v1/geo/divisions")
      .then((data) => {
        if (cancelled) return;
        setDivisions(data);
        setDivisionState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setDivisionState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [geoReload]);

  useEffect(() => {
    setDistricts([]);
    setUpazilas([]);
    setValue("districtId", "");
    setValue("upazilaId", "");
    setDistrictState("idle");
    setUpazilaState("idle");

    if (!divisionId) return;

    let cancelled = false;
    setDistrictState("loading");
    fetchGeo(`/api/v1/geo/districts?divisionId=${encodeURIComponent(divisionId)}`)
      .then((data) => {
        if (cancelled) return;
        setDistricts(data);
        setDistrictState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setDistrictState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [divisionId, geoReload, setValue]);

  useEffect(() => {
    setUpazilas([]);
    setValue("upazilaId", "");
    setUpazilaState("idle");

    if (!districtId) return;

    let cancelled = false;
    setUpazilaState("loading");
    fetchGeo(`/api/v1/geo/upazilas?districtId=${encodeURIComponent(districtId)}`)
      .then((data) => {
        if (cancelled) return;
        setUpazilas(data);
        setUpazilaState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setUpazilaState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [districtId, geoReload, setValue]);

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
            districtId: districtId || null,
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
  }, [hasHydrated, items, districtId, quoteReload]);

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
    if (!turnstileToken || quoteState !== "ready") return;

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
            email: values.email || undefined,
          },
          address: {
            divisionId: values.divisionId,
            districtId: values.districtId,
            upazilaId: values.upazilaId,
            area: values.area,
            addressLine: values.addressLine,
            landmark: values.landmark || undefined,
            postcode: values.postcode || undefined,
          },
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
        data?: { orderNumber: string; accessKey: string };
        detail?: string;
      };

      if (!response.ok || !body.data) {
        setOrderError(body.detail ?? "Could not place the order. Please try again.");
        if (response.status < 500) idempotencyKeyRef.current = null;
        return;
      }

      clearCart();
      router.push(
        `/order/${encodeURIComponent(body.data.orderNumber)}?key=${encodeURIComponent(body.data.accessKey)}`,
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

  const subtotal = quote?.subtotalMinor ?? displayLines.reduce(
    (sum, line) => sum + line.lineTotalMinor,
    0,
  );
  const hasOutOfStock = displayLines.some((line) => !line.inStock);
  const quoteBlocksSubmit = quoteState === "error" || hasOutOfStock;
  const turnstileTestBypass =
    process.env.NODE_ENV !== "production" &&
    process.env.NEXT_PUBLIC_TURNSTILE_TEST_BYPASS === "1";
  const turnstileConfigured =
    Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) || turnstileTestBypass;
  const turnstileBlocksSubmit = !turnstileConfigured || !turnstileToken;
  const quoteNotReady = quoteState !== "ready";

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
              We call this number to confirm every order before dispatch.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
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
                <label htmlFor="phone" className="text-sm font-medium">
                  Mobile number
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
                  Bangladeshi mobile number. We never share it.
                </p>
                {errors.phone ? (
                  <p id="phone-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.phone.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="email" className="text-sm font-medium">
                  Email <span className="font-normal text-ink/60">(optional)</span>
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
            <p className="mt-1 text-sm text-ink/60">
              Delivery charges depend on your district.
            </p>

            {divisionState === "error" ||
            districtState === "error" ||
            upazilaState === "error" ? (
              <div
                role="alert"
                className="mt-3 flex flex-wrap items-center gap-3 text-xs text-danger"
              >
                Could not load some locations.
                <button
                  type="button"
                  onClick={() => setGeoReload((value) => value + 1)}
                  className="inline-flex min-h-11 items-center underline"
                >
                  Retry
                </button>
              </div>
            ) : null}

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="divisionId" className="text-sm font-medium">
                  Division
                </label>
                <select
                  id="divisionId"
                  {...register("divisionId")}
                  disabled={divisionState === "loading"}
                  aria-invalid={Boolean(errors.divisionId)}
                  aria-describedby={errors.divisionId ? "divisionId-error" : undefined}
                  className={fieldClass}
                >
                  <option value="">
                    {divisionState === "loading" ? "Loading…" : "Select division"}
                  </option>
                  {divisions.map((division) => (
                    <option key={division.id} value={division.id}>
                      {division.name}
                    </option>
                  ))}
                </select>
                {errors.divisionId ? (
                  <p id="divisionId-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.divisionId.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="districtId" className="text-sm font-medium">
                  District
                </label>
                <select
                  id="districtId"
                  {...register("districtId")}
                  disabled={!divisionId || districtState === "loading"}
                  aria-invalid={Boolean(errors.districtId)}
                  aria-describedby={errors.districtId ? "districtId-error" : undefined}
                  className={fieldClass}
                >
                  <option value="">
                    {districtState === "loading"
                      ? "Loading…"
                      : districtState === "error"
                        ? "Could not load"
                        : "Select district"}
                  </option>
                  {districts.map((district) => (
                    <option key={district.id} value={district.id}>
                      {district.name}
                    </option>
                  ))}
                </select>
                {errors.districtId ? (
                  <p id="districtId-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.districtId.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="upazilaId" className="text-sm font-medium">
                  Upazila / thana
                </label>
                <select
                  id="upazilaId"
                  {...register("upazilaId")}
                  disabled={!districtId || upazilaState === "loading"}
                  aria-invalid={Boolean(errors.upazilaId)}
                  aria-describedby={errors.upazilaId ? "upazilaId-error" : undefined}
                  className={fieldClass}
                >
                  <option value="">
                    {upazilaState === "loading"
                      ? "Loading…"
                      : upazilaState === "error"
                        ? "Could not load"
                        : "Select upazila"}
                  </option>
                  {upazilas.map((upazila) => (
                    <option key={upazila.id} value={upazila.id}>
                      {upazila.name}
                    </option>
                  ))}
                </select>
                {errors.upazilaId ? (
                  <p id="upazilaId-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.upazilaId.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="area" className="text-sm font-medium">
                  Area
                </label>
                <input
                  id="area"
                  autoComplete="address-level3"
                  {...register("area")}
                  aria-invalid={Boolean(errors.area)}
                  aria-describedby={errors.area ? "area-error" : undefined}
                  className={fieldClass}
                />
                {errors.area ? (
                  <p id="area-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.area.message}
                  </p>
                ) : null}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="addressLine" className="text-sm font-medium">
                  House, road, block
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

              <div className="sm:col-span-2">
                <label htmlFor="landmark" className="text-sm font-medium">
                  Landmark <span className="font-normal text-ink/60">(optional)</span>
                </label>
                <input
                  id="landmark"
                  {...register("landmark")}
                  aria-invalid={Boolean(errors.landmark)}
                  aria-describedby={errors.landmark ? "landmark-error" : undefined}
                  className={fieldClass}
                />
                {errors.landmark ? (
                  <p id="landmark-error" role="alert" className="mt-1 text-xs text-danger">
                    {errors.landmark.message}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="postcode" className="text-sm font-medium">
                  Postcode <span className="font-normal text-ink/60">(optional)</span>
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
            </div>
          </section>

          <section aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="font-display text-2xl">
              Payment
            </h2>
            <div className="mt-4 rounded-xl border-2 border-ink bg-surface p-4">
              <p className="text-sm font-medium">Cash on Delivery</p>
              <p className="mt-1 text-sm leading-6 text-ink/60">
                Pay the courier when the parcel arrives. Please keep the exact amount
                ready.
              </p>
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
                turnstileBlocksSubmit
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
                  <p className="mt-0.5 text-xs text-ink/60">{line.variantTitle}</p>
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
              <span>Delivery</span>
              <span>
                {quoteState === "loading"
                  ? "Calculating…"
                  : quote?.deliveryFeeMinor === null || quote === null
                    ? "Select a district"
                    : quote.deliveryFeeMinor === 0
                      ? "Free"
                      : formatBdt(quote.deliveryFeeMinor)}
              </span>
            </div>
            {quote?.delivery && quote.delivery.freeOverMinor !== null && subtotal < quote.delivery.freeOverMinor ? (
              <p className="text-xs text-ink/60">
                Free delivery over {formatBdt(quote.delivery.freeOverMinor)}.
              </p>
            ) : null}
            <div className="flex items-baseline justify-between border-t border-line pt-2 text-base font-medium">
              <span>Total</span>
              <span>
                {quote?.totalMinor === null || quote === null
                  ? "—"
                  : formatBdt(quote.totalMinor)}
              </span>
            </div>
            <p className="text-xs text-ink/60">
              Final prices and delivery are confirmed on this page after you select a
              district.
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
