import "dotenv/config";
import { Pool } from "pg";

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error("DATABASE_URL is not set");
    process.exitCode = 1;
    return;
  }

  const pool = new Pool({ connectionString, max: 1 });

  try {
    const result = await pool.query<{ ok: number }>("select 1 as ok");
    console.log("PostgreSQL OK:", result.rows[0]);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("PostgreSQL ping failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
