import type { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { enforceRateLimit } from "@/lib/rate-limit-http";
import { formatBdt } from "@/lib/money";
import { getPublicProductBySlug } from "@/modules/catalog/public";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  const limited = enforceRateLimit(request, {
    key: "product-og",
    limit: 60,
    windowMs: 60_000,
    instance: "/api/og/product/:slug",
  });
  if (limited) return limited;

  const { slug } = await context.params;
  const product = await getPublicProductBySlug(slug);

  if (!product) {
    return new Response("Product not found", { status: 404 });
  }

  let imageData: string | null = null;
  const image = product.images[0];
  if (image) {
    try {
      const response = await fetch(image.url);
      if (response.ok) {
        const contentType = response.headers.get("content-type") ?? "image/webp";
        const buffer = Buffer.from(await response.arrayBuffer());
        imageData = `data:${contentType};base64,${buffer.toString("base64")}`;
      }
    } catch {
      imageData = null;
    }
  }

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          background: "#FAFAF7",
          padding: "64px",
          gap: "48px",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1,
          }}
        >
          <div
            style={{
              fontSize: 24,
              letterSpacing: 5,
              textTransform: "uppercase",
              color: "#B4532A",
            }}
          >
            ThreeCart
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 64, lineHeight: 1.08, color: "#0B0B0C" }}>
              {product.name}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 28 }}>
              <div style={{ fontSize: 42, color: "#0B0B0C" }}>
                {formatBdt(product.minPriceMinor)}
              </div>
              {product.inStock ? (
                <div
                  style={{
                    fontSize: 22,
                    color: "#1F6F5C",
                    border: "2px solid #1F6F5C",
                    borderRadius: 999,
                    padding: "6px 18px",
                  }}
                >
                  In Stock
                </div>
              ) : null}
            </div>
          </div>
          <div style={{ fontSize: 24, color: "#71717A" }}>
            Cash on Delivery · Bangladesh
          </div>
        </div>

        {imageData ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageData}
            alt=""
            width={420}
            height={525}
            style={{ objectFit: "cover", borderRadius: 24, background: "#EDE8DF" }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 420,
              height: 525,
              borderRadius: 24,
              background: "#EDE8DF",
              color: "#B9B2A6",
              fontSize: 96,
            }}
          >
            {product.name.slice(0, 2).toUpperCase()}
          </div>
        )}
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
      },
    },
  );
}
