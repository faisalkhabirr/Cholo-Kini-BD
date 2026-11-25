import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ensureOrderEventListener,
  notifyOrderEvent,
  stopOrderEventListener,
  subscribeOrderEvents,
  type OrderEventPayload,
} from "@/modules/orders/realtime";

const runIntegration = process.env.RUN_INTEGRATION === "1";

describe.skipIf(!runIntegration)("order realtime", () => {
  beforeAll(async () => {
    await ensureOrderEventListener();
  });

  afterAll(async () => {
    await stopOrderEventListener();
  });

  it(
    "delivers an order event through LISTEN/NOTIFY",
    { timeout: 10_000 },
    async () => {
      const expected: Omit<OrderEventPayload, "at"> = {
        eventId: 424242,
        type: "order.updated",
        orderId: randomUUID(),
        orderNumber: "CK-REALTIME-TEST",
        status: "confirmed",
        previousStatus: "pending",
      };

      const received = new Promise<OrderEventPayload>((resolve, reject) => {
        let unsubscribe: (() => void) | null = null;
        const timer = setTimeout(() => {
          unsubscribe?.();
          reject(new Error("Timed out waiting for order event"));
        }, 5_000);

        unsubscribe = subscribeOrderEvents({
          next: (payload) => {
            clearTimeout(timer);
            unsubscribe?.();
            resolve(payload);
          },
          close: () => {
            clearTimeout(timer);
          },
        });
      });

      await notifyOrderEvent(expected);

      const payload = await received;
      expect(payload).toMatchObject(expected);
      expect(typeof payload.at).toBe("string");
    },
  );
});
