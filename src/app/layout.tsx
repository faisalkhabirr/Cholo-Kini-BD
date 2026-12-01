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
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
