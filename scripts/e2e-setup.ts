import {
  closeE2EFixtures,
  prepareE2EFixtures,
} from "./e2e-fixtures";

async function main() {
  await prepareE2EFixtures();
  await closeE2EFixtures();
  console.log("E2E fixtures ready");
}

main().catch(async (error) => {
  console.error(
    "E2E setup failed",
    error instanceof Error ? error.message : error,
  );
  await closeE2EFixtures().catch(() => undefined);
  process.exit(1);
});
