import "dotenv/config";
import { pool } from "../src/db";
import { reconcileInventory } from "../src/modules/inventory/service";

async function main() {
  const result = await reconcileInventory();
  console.log(JSON.stringify(result, null, 2));
  await pool.end();
  process.exit(result.mismatches.length > 0 ? 1 : 0);
}

main().catch(async (error) => {
  console.error(
    "Reconciliation failed",
    error instanceof Error ? error.message : error,
  );
  await pool.end().catch(() => undefined);
  process.exit(1);
});
