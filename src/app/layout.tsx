import type { Metadata } from "next";
import type { ReactNode } from "react";
import { env } from "@/lib/env";
import "./globals.css";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(env.APP_URL),
    title: {
      default: "Cholo Kini",
      template: "%s | Cholo Kini",
    },
    description:
      "Everyday essentials for baby, grooming, kitchen and home — delivered across Bangladesh with Cash on Delivery.",
    robots: env.SITE_NOINDEX === "true" ? { index: false, follow: false } : undefined,
    openGraph: {
      type: "website",
      siteName: "Cholo Kini",
      locale: "en_BD",
    },
    twitter: {
      card: "summary_large_image",
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Product images are served from R2 on a different origin. A preconnect lets
  // the LCP image skip DNS + TCP + TLS; React 19 hoists this into <head>.
  const imageOrigin = env.R2_PUBLIC_BASE_URL
    ? new URL(env.R2_PUBLIC_BASE_URL).origin
    : null;

  return (
    <html lang="en">
      <body>
        {imageOrigin ? <link rel="preconnect" href={imageOrigin} /> : null}
        {children}
      </body>
    </html>
  );
}
