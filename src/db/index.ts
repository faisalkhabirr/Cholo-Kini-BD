import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema/index";

const globalForDb = globalThis as unknown as {
  __threeCartPool?: Pool;
};

const isNewPool = !globalForDb.__threeCartPool;

export const pool =
  globalForDb.__threeCartPool ??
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
  globalForDb.__threeCartPool = pool;
}

export const db = drizzle(pool, { schema });
