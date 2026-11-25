import { isIP } from "node:net";
import type { NextRequest } from "next/server";

export function getClientIp(request: NextRequest): string | null {
  const candidates = [
    request.headers.get("cf-connecting-ip"),
    request.headers.get("x-forwarded-for")?.split(",")[0],
  ];

  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value && isIP(value)) return value;
  }

  return null;
}

export function getUserAgent(request: NextRequest): string | null {
  return request.headers.get("user-agent")?.slice(0, 500) || null;
}
