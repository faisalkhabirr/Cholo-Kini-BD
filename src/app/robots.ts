import type { MetadataRoute } from "next";

const base = (process.env.APP_URL ?? "https://cholokinibd.shop").replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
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
