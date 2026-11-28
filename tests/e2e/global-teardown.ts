import {
  cleanupE2EFixtures,
  closeE2EFixtures,
} from "../../scripts/e2e-fixtures";

export default async function globalTeardown() {
  await cleanupE2EFixtures();
  await closeE2EFixtures();
}
