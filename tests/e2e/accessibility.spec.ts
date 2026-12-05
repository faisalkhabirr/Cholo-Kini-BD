import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";
import { acceptNecessaryConsent, loginAs } from "./helpers";

async function expectNoSeriousAxe(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const serious = results.violations.filter(
    (violation) =>
      violation.impact === "critical" || violation.impact === "serious",
  );
  expect(
    serious.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target),
    })),
    `${label} accessibility violations`,
  ).toEqual([]);
}

test("home, shop, and PDP have no serious axe violations", async ({ page }) => {
  await acceptNecessaryConsent(page.context());
  await page.goto("/");
  await expectNoSeriousAxe(page, "home");

  await page.goto("/shop");
  await expectNoSeriousAxe(page, "shop");
  const headingOrder = await new AxeBuilder({ page })
    .withRules(["heading-order"])
    .analyze();
  expect(headingOrder.violations.map((violation) => violation.id)).toEqual([]);

  await page.goto(`/product/${E2E.productSlug}`);
  await expectNoSeriousAxe(page, "PDP");
});

test("cart and checkout have no serious axe violations", async ({ page }) => {
  await acceptNecessaryConsent(page.context());
  await page.goto(`/product/${E2E.productSlug}`);
  await page.getByTestId("add-to-cart").click();
  await page.goto("/cart");
  await expectNoSeriousAxe(page, "cart");

  await page.goto("/checkout");
  await expectNoSeriousAxe(page, "checkout");
});

test("admin login and order list have no serious axe violations", async ({ page }) => {
  await page.goto("/admin/login");
  await expectNoSeriousAxe(page, "admin login");
  await loginAs(page, E2E.moderatorEmail);
  await page.goto("/admin/orders");
  await expectNoSeriousAxe(page, "admin orders");
});
