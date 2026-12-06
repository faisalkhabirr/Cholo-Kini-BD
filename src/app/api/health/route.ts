import { sql } from "drizzle-orm";
import { db } from "@/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const processStartedAt = Date.now();

export async function GET() {
  const started = Date.now();

  try {
    await db.execute(sql`select 1`);

    return Response.json(
      {
        status: "ok",
        db: "ok",
        version: process.env.npm_package_version ?? "0.1.0",
        uptimeSeconds: Math.floor((Date.now() - processStartedAt) / 1000),
        sentry: process.env.SENTRY_DSN ? "configured" : "disabled",
        time: new Date().toISOString(),
        latencyMs: Date.now() - started,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return Response.json(
      {
        status: "error",
        db: "error",
        time: new Date().toISOString(),
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
