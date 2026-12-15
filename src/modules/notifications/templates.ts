import { formatBdt } from "@/lib/money";
import { shippingMethodLabel } from "@/lib/shipping";
import { displayVariantTitle } from "@/lib/variant-title";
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
  customerPhone: string;
  addressLine: string;
  city: string | null;
  postcode: string | null;
  shippingMethod: string | null;
  divisionName: string | null;
  districtName: string | null;
  upazilaName: string | null;
  area: string | null;
  cancelledReason: string | null;
  items: EmailOrderItem[];
};

const SUBJECTS: Record<string, string> = {
  order_confirmation: "Order {orderNumber} received — {storeName}",
  order_confirmed: "Order {orderNumber} confirmed — {storeName}",
  order_shipped: "Order {orderNumber} is on the way — {storeName}",
  order_delivered: "Order {orderNumber} delivered — {storeName}",
  order_cancelled: "Order {orderNumber} cancelled — {storeName}",
  order_failed: "Delivery attempt for {orderNumber} failed — {storeName}",
  order_returned: "Return recorded for {orderNumber} — {storeName}",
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

function trackingUrl(orderNumber: string, appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/track?order=${encodeURIComponent(orderNumber)}`;
}

function deliveryAddressLines(order: EmailOrder): string[] {
  if (order.city) {
    const cityLine = `${order.city}${order.postcode ? ` ${order.postcode}` : ""}`;
    return [order.addressLine, cityLine, `Phone: ${order.customerPhone}`];
  }

  const legacyPlace = [order.upazilaName, order.districtName]
    .filter((part): part is string => Boolean(part))
    .join(", ");
  const legacyLine = `${order.addressLine}${order.area ? `, ${order.area}` : ""}${legacyPlace ? `, ${legacyPlace}` : ""}`;
  const lines = [legacyLine];
  if (order.postcode) lines.push(order.postcode);
  if (order.divisionName) lines.push(order.divisionName);
  lines.push(`Phone: ${order.customerPhone}`);
  return lines;
}

export function renderOrderEmail(input: {
  template: string;
  order: EmailOrder;
  to: string;
  from: string;
  storeName: string;
  appUrl: string;
  replyTo?: string;
}): EmailMessage {
  const { order, storeName } = input;
  const subjectTemplate =
    SUBJECTS[input.template] ?? "Order {orderNumber} update — {storeName}";
  const subject = subjectTemplate
    .replace("{orderNumber}", order.orderNumber)
    .replace("{storeName}", storeName);
  const intro =
    INTROS[input.template] ??
    "There is an update to your order. Please contact us if you have questions.";

  const lines = order.items
    .map((item) => {
      const variant = displayVariantTitle(item.variantTitle);
      return `<tr>
          <td style="padding:6px 0;border-bottom:1px solid #e3e0d8;">${escapeHtml(item.productName)}${variant ? ` — ${escapeHtml(variant)}` : ""}</td>
          <td style="padding:6px 0;border-bottom:1px solid #e3e0d8;text-align:center;">${item.qty}</td>
          <td style="padding:6px 0;border-bottom:1px solid #e3e0d8;text-align:right;">${escapeHtml(formatBdt(item.lineTotalMinor))}</td>
        </tr>`;
    })
    .join("");

  const link =
    input.template === "order_confirmation"
      ? trackingUrl(order.orderNumber, input.appUrl)
      : null;

  const deliveryLabel = shippingMethodLabel(order.shippingMethod) ?? "Delivery";
  const addressLines = deliveryAddressLines(order);

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;background:#fafaf7;color:#0b0b0c;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:24px;">
    <p style="font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#b4532a;margin:0 0 16px;">${escapeHtml(storeName)}</p>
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
      <tr><td>${escapeHtml(deliveryLabel)}</td><td style="text-align:right;">${order.deliveryFeeMinor === 0 ? "Free" : escapeHtml(formatBdt(order.deliveryFeeMinor))}</td></tr>
      <tr><td style="font-weight:bold;padding-top:8px;">Total (COD)</td><td style="text-align:right;font-weight:bold;padding-top:8px;">${escapeHtml(formatBdt(order.totalMinor))}</td></tr>
    </table>

    <p style="margin:20px 0 0;line-height:1.6;font-size:14px;">
      <strong>Delivery address</strong><br />
      ${escapeHtml(order.customerName)}<br />
      ${addressLines.map((line) => escapeHtml(line)).join("<br />\n      ")}
    </p>

    ${
      order.cancelledReason
        ? `<p style="margin:16px 0 0;font-size:14px;color:#b42318;">Reason: ${escapeHtml(order.cancelledReason)}</p>`
        : ""
    }

    ${
      link
        ? `<p style="margin:20px 0 0;font-size:14px;"><a href="${escapeHtml(link)}" style="color:#b4532a;">Track your order</a> — enter your phone number to view it.</p>`
        : ""
    }

    <p style="margin:24px 0 0;font-size:12px;color:#71717a;line-height:1.6;">
      Cash on Delivery. We never show stock counts. Keep this email for your records.
    </p>
  </div>
</body>
</html>`;

  const textLines = order.items
    .map((item) => {
      const variant = displayVariantTitle(item.variantTitle);
      return `- ${item.productName}${variant ? ` — ${variant}` : ""} × ${item.qty}: ${formatBdt(item.lineTotalMinor)}`;
    })
    .join("\n");

  const text = [
    storeName,
    `Order ${order.orderNumber}`,
    `Hi ${order.customerName},`,
    intro,
    `Status: ${STATUS_LABELS[order.status] ?? order.status}`,
    "",
    textLines,
    "",
    `Subtotal: ${formatBdt(order.subtotalMinor)}`,
    `${deliveryLabel}: ${order.deliveryFeeMinor === 0 ? "Free" : formatBdt(order.deliveryFeeMinor)}`,
    `Total (COD): ${formatBdt(order.totalMinor)}`,
    "",
    "Delivery address:",
    order.customerName,
    ...addressLines,
    order.cancelledReason ? `Reason: ${order.cancelledReason}` : "",
    link ? `Track your order: ${link}` : "",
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
