import { defineConfig, devices } from "@playwright/test";

const testPort = Number(process.env.SWA_STATIC_PORT ?? "3000");
if (!Number.isInteger(testPort) || testPort < 1 || testPort > 65_535) {
  throw new Error("SWA_STATIC_PORT_invalid");
}

export default defineConfig({
  testDir: "./tests/e2e",
  testIgnore: ["**/production-http.spec.ts", "**/outreach-production-http.spec.ts"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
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
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
  ],
});
