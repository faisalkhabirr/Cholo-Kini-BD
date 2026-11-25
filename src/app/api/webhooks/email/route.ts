import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { problem } from "@/lib/api-problem";
import { env } from "@/lib/env";
import {
  applyEmailProviderEvent,
  type ResendWebhookEvent,
} from "@/modules/notifications/service";
import { verifySvixSignature } from "@/modules/notifications/webhook";

export async function POST(request: NextRequest) {
  if (!env.RESEND_WEBHOOK_SECRET) {
    return problem(
      503,
      "EMAIL_WEBHOOK_NOT_CONFIGURED",
      "Webhook unavailable",
      "The email webhook secret is not configured.",
      "/api/webhooks/email",
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 256 * 1024) {
    return problem(
      413,
      "PAYLOAD_TOO_LARGE",
      "Payload too large",
      "The webhook payload is too large.",
      "/api/webhooks/email",
    );
  }

  const rawBody = await request.text();
  const valid = verifySvixSignature({
    rawBody,
    headers: request.headers,
    secret: env.RESEND_WEBHOOK_SECRET,
  });

  if (!valid) {
    return problem(
      401,
      "INVALID_WEBHOOK_SIGNATURE",
      "Invalid signature",
      "The webhook signature could not be verified.",
      "/api/webhooks/email",
    );
  }

  let event: ResendWebhookEvent;
  try {
    event = JSON.parse(rawBody) as ResendWebhookEvent;
  } catch {
    return problem(
      400,
      "INVALID_WEBHOOK",
      "Invalid webhook",
      "The webhook payload is not valid JSON.",
      "/api/webhooks/email",
    );
  }

  await applyEmailProviderEvent(event);
  return NextResponse.json({ received: true });
}
