const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReportRange = {
  from: string;
  to: string;
  start: Date;
  endExclusive: Date;
  dateKeys: string[];
};

export type ReportRangeResult =
  | { ok: true; range: ReportRange }
  | { ok: false; error: string };

const dhakaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function dhakaDateString(date = new Date()): string {
  return dhakaDateFormatter.format(date);
}

function startOfDhakaDate(value: string): Date | null {
  if (!DATE_RE.test(value)) return null;
  const date = new Date(`${value}T00:00:00+06:00`);
  if (Number.isNaN(date.getTime())) return null;
  return dhakaDateString(date) === value ? date : null;
}

function dateKeysBetween(from: string, to: string): string[] {
  const keys: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);

  while (cursor.getTime() <= end.getTime()) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setTime(cursor.getTime() + DAY_MS);
  }

  return keys;
}

export function resolveReportRange(input?: {
  from?: string;
  to?: string;
}): ReportRangeResult {
  const today = dhakaDateString();
  const from = input?.from || today;
  const to = input?.to || today;

  const start = startOfDhakaDate(from);
  const toStart = startOfDhakaDate(to);
  if (!start || !toStart) {
    return { ok: false, error: "Use valid dates in YYYY-MM-DD format." };
  }
  if (start.getTime() > toStart.getTime()) {
    return { ok: false, error: "The start date must be on or before the end date." };
  }

  const days = Math.round((toStart.getTime() - start.getTime()) / DAY_MS) + 1;
  if (days > 90) {
    return { ok: false, error: "Reports are limited to 90 days." };
  }

  return {
    ok: true,
    range: {
      from,
      to,
      start,
      endExclusive: new Date(toStart.getTime() + DAY_MS),
      dateKeys: dateKeysBetween(from, to),
    },
  };
}
