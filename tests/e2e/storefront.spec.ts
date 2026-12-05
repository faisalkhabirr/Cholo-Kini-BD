import { expect, test } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";
import {
  BASE_URL,
  acceptNecessaryConsent,
  loginAs,
  nextIp,
  openOrderFromList,
  waitForAdminHydration,
} from "./helpers";

test("consent gate blocks analytics scripts", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Your privacy choices" });
  await expect(dialog).toBeVisible();
  await expect(page.locator('script[src*="googletagmanager"]')).toHaveCount(0);
  await expect(page.locator('script[src*="connect.facebook.net"]')).toHaveCount(0);

  await dialog.getByRole("button", { name: "Necessary only" }).click();
  await expect(dialog).toBeHidden();

  const consent = (await page.context().cookies()).find(
    (cookie) => cookie.name === "ck_consent",
  );
  expect(consent).toBeTruthy();
  const parsed = JSON.parse(decodeURIComponent(consent!.value)) as {
    analytics: boolean;
    marketing: boolean;
  };
  expect(parsed).toMatchObject({ analytics: false, marketing: false });

  await page.reload();
  await expect(dialog).toBeHidden();
});

test("the PDP hints its first gallery image for LCP", async ({ page }) => {
  await acceptNecessaryConsent(page.context());
  await page.goto(`/product/${E2E.productSlug}`);
  const first = page
    .getByRole("button", { name: "Open image 1 full screen" })
    .locator("img");
  // Next 15.5 forwards fetchPriority verbatim and no longer derives it from
  // `priority`; without the attribute the browser discovers the LCP image late.
  await expect(first).toHaveAttribute("fetchpriority", "high");
  await expect(first).not.toHaveAttribute("loading", "lazy");
});

test("cart persists and the drawer closes with Escape", async ({ page }) => {
  await acceptNecessaryConsent(page.context());
  await page.goto(`/product/${E2E.productSlug}`);
  await page.getByTestId("add-to-cart").click();
  await expect(page.getByText("Added to your cart.")).toBeVisible();

  await page.reload();
  const cartButton = page.getByRole("button", { name: /^Cart/ });
  await expect(cartButton).toContainText("1");

  await cartButton.click();
  const drawer = page.getByRole("dialog", { name: "Your cart" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("COD purchase flows through confirmation, shipping, and delivery", async ({
  browser,
}) => {
  const customerContext = await browser.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const customer = await customerContext.newPage();
  await acceptNecessaryConsent(customerContext);

  await customer.goto(`/product/${E2E.productSlug}`);
  await customer.getByTestId("add-to-cart").click();
  await customer.getByRole("button", { name: /^Cart/ }).click();
  await customer.getByRole("link", { name: "Checkout" }).click();
  await expect(customer).toHaveURL(/\/checkout$/);

  await customer.getByLabel("Full name").fill("Browser Test Customer");
  await customer.getByLabel("Mobile number").fill("01712345678");
  await customer.getByLabel("Division").selectOption({ label: "Dhaka" });
  await customer.getByLabel("District").selectOption({ label: "Dhaka" });
  const upazila = customer.getByLabel(/Upazila/);
  await expect(upazila.locator("option").nth(1)).toBeAttached();
  const upazilaValue = await upazila.locator("option").nth(1).getAttribute("value");
  await upazila.selectOption(upazilaValue!);
  await customer.getByLabel("Area").fill("Gulshan");
  await customer.getByLabel("House, road, block").fill("House 1, Road 2");

  const placeOrder = customer.getByRole("button", { name: /Place order/ });
  await expect(placeOrder).toBeEnabled({ timeout: 20_000 });
  await placeOrder.click();
  await customer.waitForURL(/\/order\/CK-\d{8}-\d+/);
  const orderNumber = customer.url().match(/\/order\/(CK-[^?]+)/)![1]!;
  await expect(customer.getByText("Order received")).toBeVisible();

  const moderatorContext = await browser.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const moderator = await moderatorContext.newPage();
  await loginAs(moderator, E2E.moderatorEmail);
  await openOrderFromList(moderator, orderNumber);
  const detailPath = new URL(moderator.url()).pathname;
  await moderator.getByRole("button", { name: "Confirm order" }).click();
  const confirmDialog = moderator.getByRole("dialog");
  await confirmDialog.getByRole("button", { name: "Confirm order" }).click();
  await expect(confirmDialog).toBeHidden();
  await expect(moderator.getByText("Confirmed", { exact: true }).first()).toBeVisible();

  const workerContext = await browser.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const worker = await workerContext.newPage();
  await loginAs(worker, E2E.workerEmail);
  await worker.goto(detailPath);
  await waitForAdminHydration(worker);

  await worker.getByRole("button", { name: "Mark ready" }).click();
  await worker.getByRole("dialog").getByRole("button", { name: "Mark ready" }).click();
  await expect(worker.getByText("Ready", { exact: true }).first()).toBeVisible();

  await worker.getByRole("button", { name: "Mark shipped" }).click();
  const shipDialog = worker.getByRole("dialog");
  await shipDialog.getByLabel("Courier").fill("Pathao");
  await shipDialog.getByLabel(/Tracking code/).fill("E2E-TRK-1");
  await shipDialog.getByRole("button", { name: "Mark shipped" }).click();
  await expect(worker.getByText("Shipped", { exact: true }).first()).toBeVisible();

  await worker.getByRole("button", { name: "Mark delivered" }).click();
  await worker.getByRole("dialog").getByRole("button", { name: "Mark delivered" }).click();
  await expect(worker.getByText("Delivered", { exact: true }).first()).toBeVisible();

  await worker.goto(`/admin/inventory?q=${E2E.sku}`);
  const row = worker.getByRole("row").filter({ hasText: E2E.sku });
  await expect(row.locator("td").nth(2)).toHaveText("999");

  await Promise.all([
    customerContext.close(),
    moderatorContext.close(),
    workerContext.close(),
  ]);
});
