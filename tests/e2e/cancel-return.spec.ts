import { expect, test } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";
import {
  BASE_URL,
  apiLogin,
  createOrderViaApi,
  findAdminOrderId,
  loginAs,
  nextIp,
  openOrderFromList,
  waitForAdminHydration,
} from "./helpers";

test("cancel and return flows update the order", async ({ browser, playwright }) => {
  const creator = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });

  const cancelledOrder = await createOrderViaApi(creator);

  const moderatorContext = await browser.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const moderator = await moderatorContext.newPage();
  await loginAs(moderator, E2E.moderatorEmail);
  await openOrderFromList(moderator, cancelledOrder.orderNumber);
  await moderator.getByRole("button", { name: "Cancel order" }).click();
  const cancelDialog = moderator.getByRole("dialog");
  await cancelDialog.getByLabel("Reason").fill("E2E customer unreachable");
  await cancelDialog.getByRole("button", { name: "Cancel order" }).click();
  // `next dev` compiles the RSC payload for the refreshed page on first use,
  // which can take longer than the default 10s expect timeout on a cold run.
  await expect(moderator.getByText("Cancelled", { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });

  const cancelledCheck = await creator.get(
    `/api/v1/orders/${cancelledOrder.orderNumber}?key=${cancelledOrder.accessKey}`,
  );
  expect(cancelledCheck.status()).toBe(200);
  const cancelledBody = (await cancelledCheck.json()) as {
    data: { status: string };
  };
  expect(cancelledBody.data.status).toBe("cancelled");

  const returnedOrder = await createOrderViaApi(creator);
  const moderatorApi = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  await apiLogin(moderatorApi, E2E.moderatorEmail);
  const orderId = await findAdminOrderId(moderatorApi, returnedOrder.orderNumber);

  const confirmed = await moderatorApi.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: { toStatus: "confirmed", expectedStatus: "pending" },
    },
  );
  expect(confirmed.status()).toBe(200);

  const workerApi = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  await apiLogin(workerApi, E2E.workerEmail);

  const ready = await workerApi.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: { toStatus: "ready", expectedStatus: "confirmed" },
    },
  );
  expect(ready.status()).toBe(200);

  const shipped = await workerApi.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: {
        toStatus: "shipped",
        expectedStatus: "ready",
        courierName: "Pathao",
        trackingCode: "E2E-RETURN-1",
      },
    },
  );
  expect(shipped.status()).toBe(200);

  const managerContext = await browser.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const manager = await managerContext.newPage();
  await loginAs(manager, E2E.managerEmail);
  await manager.goto(`/admin/orders/${orderId}`);
  await waitForAdminHydration(manager);
  await manager.getByRole("button", { name: "Mark returned" }).click();
  const returnDialog = manager.getByRole("dialog");
  await returnDialog.getByLabel("Sellable — restock").check();
  await returnDialog.getByLabel("Reason").fill("E2E sellable return");
  await returnDialog.getByRole("button", { name: "Mark returned" }).click();
  await expect(manager.getByText("Returned", { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });

  const returnedCheck = await creator.get(
    `/api/v1/orders/${returnedOrder.orderNumber}?key=${returnedOrder.accessKey}`,
  );
  const returnedBody = (await returnedCheck.json()) as {
    data: { status: string };
  };
  expect(returnedBody.data.status).toBe("returned");

  await Promise.all([
    creator.dispose(),
    moderatorApi.dispose(),
    workerApi.dispose(),
    moderatorContext.close(),
    managerContext.close(),
  ]);
});
