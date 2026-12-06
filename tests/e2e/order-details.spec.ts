import { expect, test } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";
import {
  BASE_URL,
  apiLogin,
  createOrderViaApi,
  findAdminOrderId,
  loginAs,
  nextIp,
  waitForAdminHydration,
} from "./helpers";

test("moderator corrects customer details before shipping", async ({
  browser,
  playwright,
}) => {
  const creator = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const order = await createOrderViaApi(creator);
  const storedPhone = `+880${order.phone.slice(1)}`;

  const api = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  await apiLogin(api, E2E.moderatorEmail);
  const orderId = await findAdminOrderId(api, order.orderNumber);

  const context = await browser.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const page = await context.newPage();
  await loginAs(page, E2E.moderatorEmail);
  await page.goto(`/admin/orders/${orderId}`);
  await waitForAdminHydration(page);

  await expect(page.getByRole("link", { name: storedPhone })).toBeVisible();

  await page.getByRole("button", { name: "Edit customer details" }).click();
  await page.getByLabel("Phone").fill("01712345678");
  await page.getByLabel("Why is this changing?").fill("E2E phone correction");
  await page.getByRole("button", { name: "Save details" }).click();

  await expect(
    page.getByText("Customer details updated").first(),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("link", { name: "+8801712345678" }),
  ).toBeVisible();

  const check = await api.get(`/api/v1/admin/orders/${orderId}`);
  expect(check.status()).toBe(200);
  const body = (await check.json()) as {
    data: { customerPhone: string; status: string };
  };
  expect(body.data.customerPhone).toBe("+8801712345678");
  expect(body.data.status).toBe("pending");

  await context.close();
  await api.dispose();
  await creator.dispose();
});
