import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://localhost:3100";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  outputDir: "test-results",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /mobile\.spec\.ts/,
    },
    {
      name: "mobile-360",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
  webServer: {
    command:
      "rm -rf .next && pnpm db:seed:demo && pnpm tsx scripts/e2e-setup.ts && NEXT_PUBLIC_TURNSTILE_TEST_BYPASS=1 TURNSTILE_TEST_BYPASS=1 APP_URL=http://localhost:3100 pnpm dev --port 3100",
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ...process.env,
      APP_URL: BASE_URL,
      NEXT_PUBLIC_TURNSTILE_TEST_BYPASS: "1",
      TURNSTILE_TEST_BYPASS: "1",
    },
  },
});
