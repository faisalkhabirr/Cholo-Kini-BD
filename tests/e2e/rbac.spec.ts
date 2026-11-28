import { expect, test } from "@playwright/test";
import { E2E } from "../../scripts/e2e-fixtures";
import {
  BASE_URL,
  apiLogin,
  createOrderViaApi,
  findAdminOrderId,
  nextIp,
} from "./helpers";

const FULFILMENT = new Set([
  "confirmed",
  "ready",
  "shipped",
  "delivered",
  "failed",
  "returned",
]);

test("HTTP authz matrix enforces Worker scope, permissions, and CSRF", async ({
  playwright,
}) => {
  const creator = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const order = await createOrderViaApi(creator);

  const moderator = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  await apiLogin(moderator, E2E.moderatorEmail);
  const orderId = await findAdminOrderId(moderator, order.orderNumber);

  const worker = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  await apiLogin(worker, E2E.workerEmail);

  const workerList = await worker.get("/api/v1/admin/orders");
  expect(workerList.status()).toBe(200);
  const workerListBody = (await workerList.json()) as {
    data: Array<{ id: string; status: string }>;
  };
  expect(workerListBody.data.every((row) => FULFILMENT.has(row.status))).toBe(true);

  const workerPending = await worker.get(`/api/v1/admin/orders/${orderId}`);
  expect(workerPending.status()).toBe(404);

  const workerConfirm = await worker.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: { toStatus: "confirmed", expectedStatus: "pending" },
    },
  );
  expect(workerConfirm.status()).toBe(404);

  const moderatorConfirm = await moderator.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: { toStatus: "confirmed", expectedStatus: "pending" },
    },
  );
  expect(moderatorConfirm.status()).toBe(200);

  const workerVisible = await worker.get(`/api/v1/admin/orders/${orderId}`);
  expect(workerVisible.status()).toBe(200);

  const workerAfterConfirm = await worker.get("/api/v1/admin/orders");
  const workerAfterBody = (await workerAfterConfirm.json()) as {
    data: Array<{ id: string; status: string }>;
  };
  expect(workerAfterBody.data).toContainEqual(
    expect.objectContaining({ id: orderId, status: "confirmed" }),
  );

  const moderatorCancel = await moderator.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: {
        toStatus: "cancelled",
        expectedStatus: "confirmed",
        reason: "E2E unauthorized cancel",
      },
    },
  );
  expect(moderatorCancel.status()).toBe(403);

  const manager = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  await apiLogin(manager, E2E.managerEmail);
  const staff = await manager.get("/api/v1/admin/staff");
  expect(staff.status()).toBe(403);

  const anonymous = await playwright.request.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { "cf-connecting-ip": nextIp() },
  });
  const anonymousOrders = await anonymous.get("/api/v1/admin/orders");
  expect(anonymousOrders.status()).toBe(401);

  const crossOrigin = await worker.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: "https://evil.example" },
      data: { toStatus: "ready", expectedStatus: "confirmed" },
    },
  );
  expect(crossOrigin.status()).toBe(403);

  const managerCancel = await manager.post(
    `/api/v1/admin/orders/${orderId}/transitions`,
    {
      headers: { origin: BASE_URL },
      data: {
        toStatus: "cancelled",
        expectedStatus: "confirmed",
        reason: "E2E test cleanup",
      },
    },
  );
  expect(managerCancel.status()).toBe(200);

  await Promise.all([
    creator.dispose(),
    moderator.dispose(),
    worker.dispose(),
    manager.dispose(),
    anonymous.dispose(),
  ]);
});
