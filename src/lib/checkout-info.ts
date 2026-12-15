/**
 * Guest checkout "Save this information for next time" storage.
 * Browser localStorage only — never sent to the server and never holds email.
 */
export const CHECKOUT_INFO_STORAGE_KEY = "tc_checkout_info_v1";

export type SavedCheckoutInfo = {
  addressLine: string;
  city: string;
  postcode: string;
  phone: string;
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string";
}

export function loadCheckoutInfo(): SavedCheckoutInfo | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(CHECKOUT_INFO_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (
      !isNonEmptyString(record.addressLine) ||
      !isNonEmptyString(record.city) ||
      !isNonEmptyString(record.postcode) ||
      !isNonEmptyString(record.phone)
    ) {
      return null;
    }
    return {
      addressLine: record.addressLine,
      city: record.city,
      postcode: record.postcode,
      phone: record.phone,
    };
  } catch {
    return null;
  }
}

export function saveCheckoutInfo(info: SavedCheckoutInfo): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(CHECKOUT_INFO_STORAGE_KEY, JSON.stringify(info));
  } catch {
    // Storage can be unavailable (private mode, quota); checkout keeps working.
  }
}

export function clearCheckoutInfo(): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(CHECKOUT_INFO_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}
