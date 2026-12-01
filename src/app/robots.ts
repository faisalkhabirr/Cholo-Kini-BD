import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

// Read the noindex flag at runtime so the same image can be deployed to
// staging (blocked) or production (indexable) without a rebuild.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (env.SITE_NOINDEX === "true") {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  const base = env.APP_URL.replace(/\/+$/, "");

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api", "/cart", "/checkout", "/order", "/track", "/search"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
