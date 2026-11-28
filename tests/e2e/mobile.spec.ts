import { expect, test, type Page } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";
import { acceptNecessaryConsent } from "./helpers";

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${label} overflows the viewport by ${overflow}px`).toBeLessThanOrEqual(1);
}

test("360px storefront, PDP, cart, and checkout do not overflow", async ({ page }) => {
  await acceptNecessaryConsent(page.context());

  await page.goto("/");
  await expectNoHorizontalOverflow(page, "home");

  await page.goto(`/product/${E2E.productSlug}`);
  await expectNoHorizontalOverflow(page, "PDP");
  await page.getByRole("button", { name: "Add to Cart" }).click();
  await page.getByRole("button", { name: /^Cart/ }).click();

  const drawer = page.getByRole("dialog", { name: "Your cart" });
  await expect(drawer).toBeVisible();
  const box = await drawer.boundingBox();
  expect(box?.width).toBeLessThanOrEqual(360);
  await page.keyboard.press("Escape");

  await page.goto("/checkout");
  await expectNoHorizontalOverflow(page, "checkout");
  await expect(page.getByLabel("Full name")).toBeVisible();
});
