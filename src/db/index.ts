import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema/index";

const globalForDb = globalThis as unknown as {
  __cholokiniPool?: Pool;
};

const isNewPool = !globalForDb.__cholokiniPool;

export const pool =
  globalForDb.__cholokiniPool ??
  new Pool({
    connectionString: env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

if (isNewPool) {
  pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error", error.message);
  });
}

if (env.NODE_ENV !== "production") {
  globalForDb.__cholokiniPool = pool;
}

export const db = drizzle(pool, { schema });
