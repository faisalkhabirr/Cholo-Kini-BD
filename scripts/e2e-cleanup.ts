import {
  cleanupE2EFixtures,
  closeE2EFixtures,
} from "./e2e-fixtures";

async function main() {
  await cleanupE2EFixtures();
  await closeE2EFixtures();
  console.log("E2E fixtures cleaned");
}

main().catch(async (error) => {
  console.error(
    "E2E cleanup failed",
    error instanceof Error ? error.message : error,
  );
  await closeE2EFixtures().catch(() => undefined);
  process.exit(1);
});
