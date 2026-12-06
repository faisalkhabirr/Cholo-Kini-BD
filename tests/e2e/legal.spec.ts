import { expect, test } from "@playwright/test";

test("legal pages render and the footer links to them", async ({ page }) => {
  for (const path of ["/privacy", "/terms", "/returns", "/shipping", "/contact"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(
      page.getByRole("heading", { level: 1 }),
      `${path} has an h1`,
    ).toBeVisible();
  }

  await page.goto("/");
  const legal = page.getByRole("navigation", { name: "Legal" });
  await expect(
    legal.getByRole("link", { name: "Privacy" }),
  ).toHaveAttribute("href", "/privacy");
  await legal.getByRole("link", { name: "Returns" }).click();
  await expect(page).toHaveURL(/\/returns$/);
  await expect(
    page.getByRole("heading", { name: "Returns and refunds" }),
  ).toBeVisible();
});
