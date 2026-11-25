import { formatBdt } from "@/lib/money";
import type { EmailMessage } from "./types";

export type EmailOrderItem = {
  productName: string;
  variantTitle: string | null;
  qty: number;
  lineTotalMinor: number;
};

export type EmailOrder = {
  orderNumber: string;
  customerName: string;
  status: string;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  itemCount: number;
  districtName: string;
  upazilaName: string;
  area: string | null;
  addressLine: string;
  cancelledReason: string | null;
  items: EmailOrderItem[];
};

const SUBJECTS: Record<string, string> = {
  order_confirmation: "Order {orderNumber} received — Cholo Kini",
  order_confirmed: "Order {orderNumber} confirmed — Cholo Kini",
  order_shipped: "Order {orderNumber} is on the way — Cholo Kini",
  order_delivered: "Order {orderNumber} delivered — Cholo Kini",
  order_cancelled: "Order {orderNumber} cancelled — Cholo Kini",
  order_failed: "Delivery attempt for {orderNumber} failed — Cholo Kini",
  order_returned: "Return recorded for {orderNumber} — Cholo Kini",
};

const INTROS: Record<string, string> = {
  order_confirmation:
    "Thank you for your order. We will call you before dispatch to confirm it.",
  order_confirmed:
    "Your order is confirmed. We will pack it and hand it to the courier within 72 hours.",
  order_shipped:
    "Your parcel has been handed to the courier. Please keep the COD amount ready.",
  order_delivered: "Your order has been delivered. Thank you for shopping with us.",
  order_cancelled:
    "Your order has been cancelled. If you did not request this, please contact us.",
  order_failed:
    "The courier could not complete the delivery. We will contact you to arrange the next step.",
  order_returned:
    "Your return has been recorded. Sellable items are restocked; damaged items are not resold.",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Awaiting confirmation call",
  contacted: "Contacted",
  confirmed: "Confirmed",
  ready: "Ready for dispatch",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Delivery failed",
  returned: "Returned",
  expired: "Expired",
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function confirmationUrl(orderNumber: string, accessKey: string, appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/order/${encodeURIComponent(orderNumber)}?key=${encodeURIComponent(accessKey)}`;
}

export function renderOrderEmail(input: {
  template: string;
  order: EmailOrder;
  to: string;
  from: string;
  appUrl: string;
  accessKey?: string | null;
  replyTo?: string;
}): EmailMessage {
  const { order } = input;
  const subjectTemplate =
    SUBJECTS[input.template] ?? "Order {orderNumber} update — Cholo Kini";
  const subject = subjectTemplate.replace("{orderNumber}", order.orderNumber);
  const intro =
    INTROS[input.template] ??
    "There is an update to your order. Please contact us if you have questions.";

  const lines = order.items
    .map(
      (item) =>
        `<tr>
          <td style="padding:6px 0;border-bottom:1px solid #e3e0d8;">${escapeHtml(item.productName)}${item.variantTitle ? ` — ${escapeHtml(item.variantTitle)}` : ""}</td>
          <td style="padding:6px 0;border-bottom:1px solid #e3e0d8;text-align:center;">${item.qty}</td>
          <td style="padding:6px 0;border-bottom:1px solid #e3e0d8;text-align:right;">${escapeHtml(formatBdt(item.lineTotalMinor))}</td>
        </tr>`,
    )
    .join("");

  const link =
    input.template === "order_confirmation" && input.accessKey
      ? confirmationUrl(order.orderNumber, input.accessKey, input.appUrl)
      : null;

  const address = `${order.addressLine}${order.area ? `, ${order.area}` : ""}, ${order.upazilaName}, ${order.districtName}`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;background:#fafaf7;color:#0b0b0c;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:24px;">
    <p style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#b4532a;margin:0 0 16px;">Cholo Kini BD</p>
    <h1 style="font-size:24px;margin:0 0 12px;">Order ${escapeHtml(order.orderNumber)}</h1>
    <p style="margin:0 0 8px;">Hi ${escapeHtml(order.customerName)},</p>
    <p style="margin:0 0 16px;line-height:1.6;">${escapeHtml(intro)}</p>
    <p style="margin:0 0 16px;font-size:14px;color:#555;">
      Status: <strong>${escapeHtml(STATUS_LABELS[order.status] ?? order.status)}</strong>
    </p>

    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead>
        <tr>
          <th style="text-align:left;padding:6px 0;border-bottom:2px solid #0b0b0c;">Item</th>
          <th style="text-align:center;padding:6px 0;border-bottom:2px solid #0b0b0c;">Qty</th>
          <th style="text-align:right;padding:6px 0;border-bottom:2px solid #0b0b0c;">Total</th>
        </tr>
      </thead>
      <tbody>${lines}</tbody>
    </table>

    <table style="width:100%;font-size:14px;margin-top:12px;">
      <tr><td>Subtotal</td><td style="text-align:right;">${escapeHtml(formatBdt(order.subtotalMinor))}</td></tr>
      <tr><td>Delivery</td><td style="text-align:right;">${order.deliveryFeeMinor === 0 ? "Free" : escapeHtml(formatBdt(order.deliveryFeeMinor))}</td></tr>
      <tr><td style="font-weight:bold;padding-top:8px;">Total (COD)</td><td style="text-align:right;font-weight:bold;padding-top:8px;">${escapeHtml(formatBdt(order.totalMinor))}</td></tr>
    </table>

    <p style="margin:20px 0 0;line-height:1.6;font-size:14px;">
      <strong>Delivery address</strong><br />
      ${escapeHtml(address)}
    </p>

    ${
      order.cancelledReason
        ? `<p style="margin:16px 0 0;font-size:14px;color:#b42318;">Reason: ${escapeHtml(order.cancelledReason)}</p>`
        : ""
    }

    ${
      link
        ? `<p style="margin:20px 0 0;font-size:14px;"><a href="${escapeHtml(link)}" style="color:#b4532a;">View your order</a></p>`
        : ""
    }

    <p style="margin:24px 0 0;font-size:12px;color:#71717a;line-height:1.6;">
      Cash on Delivery. We never show stock counts. Keep this email for your records.
    </p>
  </div>
</body>
</html>`;

  const textLines = order.items
    .map(
      (item) =>
        `- ${item.productName}${item.variantTitle ? ` — ${item.variantTitle}` : ""} × ${item.qty}: ${formatBdt(item.lineTotalMinor)}`,
    )
    .join("\n");

  const text = [
    `Cholo Kini BD`,
    `Order ${order.orderNumber}`,
    `Hi ${order.customerName},`,
    intro,
    `Status: ${STATUS_LABELS[order.status] ?? order.status}`,
    "",
    textLines,
    "",
    `Subtotal: ${formatBdt(order.subtotalMinor)}`,
    `Delivery: ${order.deliveryFeeMinor === 0 ? "Free" : formatBdt(order.deliveryFeeMinor)}`,
    `Total (COD): ${formatBdt(order.totalMinor)}`,
    "",
    `Delivery address: ${address}`,
    order.cancelledReason ? `Reason: ${order.cancelledReason}` : "",
    link ? `View your order: ${link}` : "",
    "",
    "Cash on Delivery. Keep this email for your records.",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    from: input.from,
    to: input.to,
    subject,
    html,
    text,
    replyTo: input.replyTo,
  };
}
