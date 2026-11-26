export const ATTRIBUTION_COOKIE = "ck_attribution";

export type Attribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  fbclid?: string;
  capturedAt: string;
};

const KEYS = {
  utmSource: "utm_source",
  utmMedium: "utm_medium",
  utmCampaign: "utm_campaign",
  utmContent: "utm_content",
  utmTerm: "utm_term",
  fbclid: "fbclid",
} as const;

export function parseAttribution(search: string): Attribution | null {
  const params = new URLSearchParams(search);
  const result: Attribution = {
    capturedAt: new Date().toISOString(),
  };
  let found = false;

  for (const [field, key] of Object.entries(KEYS)) {
    const raw = params.get(key)?.trim();
    if (!raw) continue;
    const limit = field === "fbclid" ? 500 : 200;
    result[field as keyof typeof KEYS] = raw.slice(0, limit);
    found = true;
  }

  return found ? result : null;
}

export function getStoredAttribution(): Attribution | null {
  if (typeof document === "undefined") return null;
  const prefix = `${ATTRIBUTION_COOKIE}=`;
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!match) return null;

  try {
    const parsed = JSON.parse(
      decodeURIComponent(match.slice(prefix.length)),
    ) as Attribution;
    if (!parsed || typeof parsed.capturedAt !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveAttributionIfEmpty(attribution: Attribution): void {
  if (typeof document === "undefined") return;
  if (getStoredAttribution()) return;

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ATTRIBUTION_COOKIE}=${encodeURIComponent(
    JSON.stringify(attribution),
  )}; Path=/; Max-Age=${60 * 60 * 24 * 90}; SameSite=Lax${secure}`;
}

export function currentAttribution(): Attribution | null {
  const stored = getStoredAttribution();
  if (stored) return stored;
  if (typeof window === "undefined") return null;
  return parseAttribution(window.location.search);
}
