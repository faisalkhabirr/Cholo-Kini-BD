export const CONSENT_COOKIE = "ck_consent";
export const CONSENT_EVENT = "ck-consent-change";
export const CONSENT_OPEN_EVENT = "ck-consent-open";

export type Consent = {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
  version: 1;
  updatedAt: string;
};

export function parseConsent(value: string | null | undefined): Consent | null {
  if (!value) return null;

  try {
    const decoded = decodeURIComponent(value);
    const parsed = JSON.parse(decoded) as Partial<Consent>;
    if (
      parsed.version !== 1 ||
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.marketing !== "boolean"
    ) {
      return null;
    }
    return {
      necessary: true,
      analytics: parsed.analytics,
      marketing: parsed.marketing,
      version: 1,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

export function writeCookie(name: string, value: string, maxAgeSeconds: number): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
}

export function getConsent(): Consent | null {
  return parseConsent(readCookie(CONSENT_COOKIE));
}

export function saveConsent(input: {
  analytics: boolean;
  marketing: boolean;
}): Consent {
  const consent: Consent = {
    necessary: true,
    analytics: input.analytics,
    marketing: input.marketing,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  writeCookie(CONSENT_COOKIE, JSON.stringify(consent), 60 * 60 * 24 * 180);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: consent }));
  }
  return consent;
}

export function openConsentSettings(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CONSENT_OPEN_EVENT));
  }
}
