import type { TestInfo } from "@playwright/test";

export function browserOrigin(testInfo: TestInfo): string {
  const baseURL = testInfo.project.use.baseURL;
  if (typeof baseURL !== "string" || !baseURL) {
    throw new Error("Playwright baseURL is required for session cookies");
  }
  return new URL(baseURL).origin;
}
