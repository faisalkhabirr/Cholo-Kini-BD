import { processEmailOutbox } from "@/modules/notifications/service";

export async function runEmailOutboxJob(now = new Date()) {
  const result = await processEmailOutbox({ limit: 25, now });

  if (result.sent || result.failed || result.suppressed) {
    console.log(
      `Email outbox: ${result.sent} sent, ${result.failed} failed, ${result.suppressed} suppressed.`,
    );
  }

  return result;
}
