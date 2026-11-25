import { describe, expect, it } from "vitest";
import {
  allowedStaffTransitions,
  isLegalTransition,
  requiredPermissionForTransition,
  workerCanViewStatus,
} from "@/modules/orders/state-machine";

describe("order state machine", () => {
  it("allows only documented transitions", () => {
    expect(isLegalTransition("pending", "contacted")).toBe(true);
    expect(isLegalTransition("pending", "confirmed")).toBe(true);
    expect(isLegalTransition("contacted", "ready")).toBe(false);
    expect(isLegalTransition("confirmed", "shipped")).toBe(false);
    expect(isLegalTransition("ready", "shipped")).toBe(true);
    expect(isLegalTransition("shipped", "returned")).toBe(true);
    expect(isLegalTransition("delivered", "returned")).toBe(true);
    expect(isLegalTransition("cancelled", "pending")).toBe(false);
  });

  it("maps transitions to the right permissions", () => {
    expect(requiredPermissionForTransition("pending", "contacted")).toBe(
      "orders.contact",
    );
    expect(requiredPermissionForTransition("contacted", "confirmed")).toBe(
      "orders.confirm",
    );
    expect(requiredPermissionForTransition("pending", "cancelled")).toBe(
      "orders.cancel_pending",
    );
    expect(requiredPermissionForTransition("confirmed", "cancelled")).toBe(
      "orders.cancel_confirmed",
    );
    expect(requiredPermissionForTransition("ready", "shipped")).toBe("orders.fulfil");
    expect(requiredPermissionForTransition("delivered", "returned")).toBe(
      "orders.return",
    );
    expect(requiredPermissionForTransition("pending", "expired")).toBeNull();
  });

  it("shows only role-appropriate actions", () => {
    const moderator = allowedStaffTransitions("MODERATOR", "pending");
    expect(moderator.map((item) => item.to)).toEqual([
      "contacted",
      "confirmed",
      "cancelled",
    ]);

    const worker = allowedStaffTransitions("WORKER", "confirmed");
    expect(worker.map((item) => item.to)).toEqual(["ready"]);

    const manager = allowedStaffTransitions("MANAGER", "ready");
    expect(manager.map((item) => item.to)).toEqual([
      "shipped",
      "cancelled",
      "expired",
    ]);

    const owner = allowedStaffTransitions("OWNER", "delivered");
    expect(owner.map((item) => item.to)).toEqual(["returned"]);
  });

  it("scopes worker visibility to fulfilment states", () => {
    expect(workerCanViewStatus("pending")).toBe(false);
    expect(workerCanViewStatus("contacted")).toBe(false);
    expect(workerCanViewStatus("cancelled")).toBe(false);
    expect(workerCanViewStatus("confirmed")).toBe(true);
    expect(workerCanViewStatus("shipped")).toBe(true);
    expect(workerCanViewStatus("returned")).toBe(true);
  });
});
