import { expect, test } from "@playwright/test";

test.describe("Platform Smoke Tests", () => {
  test("home page loads with hero content and navigation links", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("link", { name: /create profile/i })).toBeVisible();
  });
  test("onboarding page loads correctly", async ({ page }) => {
    await page.goto("/onboarding");
    await expect(page.locator("body")).toBeVisible();
  });
  test("recruiter page loads correctly", async ({ page }) => {
    await page.goto("/recruiter");
    await expect(page.locator("body")).toBeVisible();
  });
});
