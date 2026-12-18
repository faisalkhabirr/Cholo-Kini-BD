import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, securityHeaders } from "@/lib/csp";

function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

const NOINDEX_PREFIXES = [
  "/admin",
  "/api",
  "/checkout",
  "/cart",
  "/order",
  "/search",
];

const NO_STORE_PREFIXES = [
  "/api/v1/admin",
  "/api/v1/auth",
  "/api/v1/orders",
  "/api/v1/checkout",
  "/api/v1/cart",
];

const MAX_JSON_BODY_BYTES = 1024 * 1024;
const UPLOAD_PATH = /^\/api\/v1\/admin\/products\/[^/]+\/images$/;

export function middleware(request: NextRequest) {
  const nonce = createNonce();
  const isProduction = process.env.NODE_ENV === "production";
  const csp = buildCsp(nonce, isProduction);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", csp);
  for (const [key, value] of Object.entries(securityHeaders(isProduction))) {
    response.headers.set(key, value);
  }

  const pathname = request.nextUrl.pathname;
  const matchesPrefix = (prefix: string) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`);

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (
    pathname.startsWith("/api/") &&
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    !UPLOAD_PATH.test(pathname) &&
    Number.isFinite(contentLength) &&
    contentLength > MAX_JSON_BODY_BYTES
  ) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (request.nextUrl.hostname === "localhost" ? "http" : "https");
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host") ||
      request.nextUrl.host;
    return NextResponse.json(
      {
        type: `${proto}://${host}/problems/payload_too_large`,
        title: "PAYLOAD_TOO_LARGE",
        status: 413,
        detail: "Request body is too large.",
        code: "PAYLOAD_TOO_LARGE",
        instance: pathname,
      },
      {
        status: 413,
        headers: {
          "content-type": "application/problem+json",
          "cache-control": "no-store",
        },
      },
    );
  }

  if (NOINDEX_PREFIXES.some(matchesPrefix)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  // Sensitive JSON APIs must never be cached by browsers or shared proxies.
  // The SSE stream sets its own no-cache/no-transform headers.
  if (
    pathname !== "/api/v1/admin/events" &&
    NO_STORE_PREFIXES.some(matchesPrefix)
  ) {
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
