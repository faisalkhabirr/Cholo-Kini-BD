import { env } from "@/lib/env";

function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function StoreJsonLd({ nonce }: { nonce?: string }) {
  const base = env.APP_URL.replace(/\/+$/, "");
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Cholo Kini BD",
      url: base,
      description:
        "Everyday essentials for baby, grooming, kitchen and home, delivered across Bangladesh with Cash on Delivery.",
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Cholo Kini BD",
      url: base,
      potentialAction: {
        "@type": "SearchAction",
        target: `${base}/search?q={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ];

  return (
    <script
      type="application/ld+json"
      nonce={nonce}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: safeJson(data) }}
    />
  );
}
