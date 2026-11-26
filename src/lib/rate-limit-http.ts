import type { NextRequest } from "next/server";
import type { NextResponse } from "next/server";
import { problem } from "./api-problem";
import { rateLimit } from "./rate-limit";
import { getClientIp } from "./request-meta";

export function enforceRateLimit(
  request: NextRequest,
  input: {
    key: string;
    limit: number;
    windowMs: number;
    instance: string;
  },
): NextResponse | null {
  const result = rateLimit(`${input.key}:${getClientIp(request) ?? "unknown"}`, {
    limit: input.limit,
    windowMs: input.windowMs,
  });

  if (result.ok) return null;

  const response = problem(
    429,
    "RATE_LIMITED",
    "Too many requests",
    "Please wait before trying again.",
    input.instance,
  );
  response.headers.set("Retry-After", String(result.retryAfterSeconds));
  return response;
}
