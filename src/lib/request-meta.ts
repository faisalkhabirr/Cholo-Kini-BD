import { isIP } from "node:net";
import type { NextRequest } from "next/server";

function directIp(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || !isIP(trimmed)) return null;
  return trimmed;
}

/**
 * Resolve the client IP from trusted proxy headers only.
 *
 * Cloudflare overwrites `cf-connecting-ip`; `x-real-ip` is set by the reverse
 * proxy. `x-forwarded-for` is only a fallback and the right-most valid entry is
 * used because untrusted clients can prepend spoofed values to the left side.
 */
export function getClientIp(request: NextRequest): string | null {
  const trusted =
    directIp(request.headers.get("cf-connecting-ip")) ??
    directIp(request.headers.get("x-real-ip"));
  if (trusted) return trusted;

  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  const entries = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const candidate = directIp(entries[index]);
    if (candidate) return candidate;
  }
  return null;
}

export function getUserAgent(request: NextRequest): string | null {
  const raw = request.headers.get("user-agent");
  if (!raw) return null;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 500) : null;
}
