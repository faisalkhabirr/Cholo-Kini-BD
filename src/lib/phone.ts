const BD_MOBILE = /^01[3-9]\d{8}$/;

export type PhoneNormalization =
  | { ok: true; phone: string }
  | { ok: false; error: string };

/**
 * Accepts +8801XXXXXXXXX, 8801XXXXXXXXX, 01XXXXXXXXX, or 1XXXXXXXXX
 * and normalizes to the local 11-digit form used for orders.
 */
export function normalizeBdPhone(input: string): PhoneNormalization {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: "Phone number is required." };
  }

  const digits = trimmed.replace(/\D/g, "");
  let local = digits;

  if (local.startsWith("00880")) {
    local = `0${local.slice(5)}`;
  } else if (local.startsWith("880")) {
    local = `0${local.slice(3)}`;
  } else if (local.length === 10 && local.startsWith("1")) {
    local = `0${local}`;
  }

  if (!BD_MOBILE.test(local)) {
    return {
      ok: false,
      error: "Enter a valid Bangladeshi mobile number, for example 01812 345678.",
    };
  }

  return { ok: true, phone: local };
}

export function maskBdPhone(phone: string): string {
  if (phone.length < 6) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}
