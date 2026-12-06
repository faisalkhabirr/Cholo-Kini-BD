import type { ErrorEvent } from "@sentry/nextjs";

/**
 * Sentry is not allowed to receive customer PII (AGENTS §8). This runs on
 * every event before it leaves the process: it drops the user, the request
 * body/headers/cookies, any key that looks like contact or auth data, and it
 * masks Bangladeshi phone numbers and email addresses inside messages.
 */
const SENSITIVE_KEY =
  /(phone|mobile|address|email|authorization|cookie|password|passwd|secret|token|api[_-]?key|access[_-]?key|card|otp|totp|session)/i;

const BD_PHONE = /(?:\+?880|0)1[3-9]\d{8}/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function scrubText(value: string): string {
  return value.replace(BD_PHONE, "[phone]").replace(EMAIL, "[email]");
}

function scrubRecord(record: Record<string, unknown> | undefined): void {
  if (!record) return;
  for (const key of Object.keys(record)) {
    if (SENSITIVE_KEY.test(key)) {
      record[key] = "[Filtered]";
    } else if (typeof record[key] === "string") {
      record[key] = scrubText(record[key] as string);
    }
  }
}

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent {
  delete event.user;

  if (event.request) {
    event.request = {
      url: event.request.url?.split("?")[0],
      method: event.request.method,
    };
  }

  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = event.transaction.split("?")[0];

  scrubRecord(event.extra as Record<string, unknown> | undefined);

  if (event.contexts) {
    for (const [key, value] of Object.entries(event.contexts)) {
      if (SENSITIVE_KEY.test(key) || key === "response") {
        event.contexts[key] = { filtered: true };
      } else if (value && typeof value === "object") {
        scrubRecord(value as Record<string, unknown>);
      }
    }
  }

  for (const crumb of event.breadcrumbs ?? []) {
    if (typeof crumb.message === "string") crumb.message = scrubText(crumb.message);
    scrubRecord(crumb.data as Record<string, unknown> | undefined);
  }

  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }

  return event;
}
