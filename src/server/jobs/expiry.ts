import { alertShipDeadlines, expireDueOrders } from "@/modules/orders/service";

export async function runOrderExpiryJob(now = new Date()) {
  const result = await expireDueOrders(now);
  if (result.reservationExpired || result.shipDeadlineExpired) {
    console.log(
      `Order expiry: ${result.reservationExpired} reservation(s), ${result.shipDeadlineExpired} dispatch deadline(s).`,
    );
  }
  return result;
}

export async function runShipDeadlineAlertJob(now = new Date()) {
  const alerts = await alertShipDeadlines(now);
  if (alerts > 0) {
    console.log(`Dispatch deadline alerts: ${alerts}.`);
  }
  return { alerts };
}
