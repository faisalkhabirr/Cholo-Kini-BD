export function buildCsp(nonce: string, isProduction: boolean): string {
  const scriptSources = isProduction
    ? [
        "'self'",
        `'nonce-${nonce}'`,
        "https://challenges.cloudflare.com",
        "https://www.googletagmanager.com",
        "https://connect.facebook.net",
      ]
    : [
        "'self'",
        "'unsafe-eval'",
        "'unsafe-inline'",
        "https://challenges.cloudflare.com",
        "https://www.googletagmanager.com",
        "https://connect.facebook.net",
      ];

  const connectSources = isProduction
    ? [
        "'self'",
        "https://www.google-analytics.com",
        "https://*.google-analytics.com",
        "https://analytics.google.com",
        "https://www.facebook.com",
        "https://connect.facebook.net",
        "https://challenges.cloudflare.com",
      ]
    : [
        "'self'",
        "ws:",
        "http:",
        "https:",
      ];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    "frame-src https://challenges.cloudflare.com",
    "media-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "script-src-attr 'none'",
    "manifest-src 'self'",
    ...(isProduction ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

export function securityHeaders(isProduction: boolean): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-DNS-Prefetch-Control": "off",
    "X-Permitted-Cross-Domain-Policies": "none",
    ...(isProduction
      ? { "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload" }
      : {}),
  };
}
