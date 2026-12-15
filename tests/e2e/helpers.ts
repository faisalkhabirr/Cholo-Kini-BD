import { randomUUID } from "node:crypto";
import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";

export const BASE_URL = "http://localhost:3100";

let ipCounter = 20;
let phoneCounter = 10_000_000;

export function nextIp(): string {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
}

export function nextPhone(): string {
  phoneCounter += 1;
  return `019${phoneCounter}`;
}

export async function acceptNecessaryConsent(context: BrowserContext): Promise<void> {
  const consent = {
    necessary: true,
    analytics: false,
    marketing: false,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  await context.addCookies([
    {
      name: "tc_consent",
      value: encodeURIComponent(JSON.stringify(consent)),
      domain: "localhost",
      path: "/",
    },
  ]);
}

export async function loginAs(page: Page, email: string): Promise<void> {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(E2E.password);
  await Promise.all([
    page.waitForURL(/\/admin$/),
    page.getByRole("button", { name: "Continue" }).click(),
  ]);
  // AdminEventStream only reaches this state after client hydration.
  await expect(page.getByText(/^(Live|Reconnecting)$/)).toBeVisible();
}

export async function waitForAdminHydration(page: Page): Promise<void> {
  await expect(page.getByText(/^(Live|Reconnecting)$/)).toBeVisible();
}

export async function apiLogin(
  request: APIRequestContext,
  email: string,
): Promise<void> {
  const response = await request.post("/api/v1/auth/login", {
    headers: { origin: BASE_URL },
    data: { email, password: E2E.password },
  });
  expect(response.status()).toBe(200);
}

export async function findAdminOrderId(
  request: APIRequestContext,
  orderNumber: string,
): Promise<string> {
  const response = await request.get(
    `/api/v1/admin/orders?q=${encodeURIComponent(orderNumber)}`,
  );
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: Array<{ id: string }> };
  const order = body.data.find(Boolean);
  expect(order).toBeTruthy();
  return order!.id;
}

export async function createOrderViaApi(
  request: APIRequestContext,
): Promise<{ orderNumber: string; phone: string }> {
  const productResponse = await request.get(`/api/v1/products/${E2E.productSlug}`);
  expect(productResponse.status()).toBe(200);
  const productBody = (await productResponse.json()) as {
    data: { variants: Array<{ id: string }> };
  };
  const variantId = productBody.data.variants[0]!.id;

  const phone = nextPhone();

  const response = await request.post("/api/v1/checkout/order", {
    headers: {
      "Idempotency-Key": randomUUID(),
      "cf-connecting-ip": nextIp(),
    },
    data: {
      items: [{ variantId, qty: 1 }],
      customer: { name: "E2E API Customer", phone, email: "e2e-customer@threecart.test" },
      address: {
        addressLine: "House 1, Road 2",
        city: "Chattogram",
        postcode: "4100",
      },
      shippingMethod: "inside_ctg",
      turnstileToken: "e2e-test-token",
      consent: { analytics: false, marketing: false },
    },
  });

  expect([200, 201]).toContain(response.status());
  const body = (await response.json()) as {
    data: { orderNumber: string };
  };
  return { orderNumber: body.data.orderNumber, phone };
}

export async function trackOrderViaApi(
  request: APIRequestContext,
  order: { orderNumber: string; phone: string },
): Promise<{ status: number; body: { data?: { status: string } } }> {
  const track = await request.post("/api/v1/orders/track", {
    data: { orderNumber: order.orderNumber, phone: order.phone },
  });
  expect(track.status()).toBe(200);
  const response = await request.get(`/api/v1/orders/${order.orderNumber}`);
  return {
    status: response.status(),
    body: (await response.json()) as { data?: { status: string } },
  };
}

export async function openOrderFromList(page: Page, orderNumber: string): Promise<void> {
  await page.goto("/admin/orders");
  await page.locator("#q").fill(orderNumber);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: orderNumber }).click();
  await expect(page).toHaveURL(/\/admin\/orders\/[0-9a-f-]+$/);
  await waitForAdminHydration(page);
}
