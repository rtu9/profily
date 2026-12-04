import { defineConfig, devices } from "@playwright/test";

const testPort = Number(process.env.SWA_STATIC_PORT ?? "3000");
if (!Number.isInteger(testPort) || testPort < 1 || testPort > 65_535) {
  throw new Error("SWA_STATIC_PORT_invalid");
}

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: ["**/production-http.spec.ts", "**/outreach-production-http.spec.ts"],
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  timeout: 60_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_TEST_BASE_URL || `http://127.0.0.1:${testPort}`,
    trace: "on-first-retry",
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } }
      : {}),
  },
  webServer: {
    command: "npx tsx scripts/serve-swa-static.ts",
    url: `http://127.0.0.1:${testPort}/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile-chromium",
      testMatch: "**/outreach-production-http.spec.ts",
      use: { ...devices["Pixel 7"] },
    },
  ],
});
