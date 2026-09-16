import { expect, test } from "@playwright/test";

test.describe("Platform smoke tests", () => {
  test("home exposes primary navigation and footer", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("link", { name: /create profile/i })).toBeVisible();
    await expect(page.getByRole("navigation", { name: /primary navigation/i })).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
  });

  test("onboarding role selection creates a Google OAuth link", async ({ page }) => {
    await page.goto("/onboarding");
    await page.getByRole("button", { name: /^candidate/i }).click();
    const link = page.getByRole("link", { name: /continue with google/i });
    await expect(link).toHaveAttribute("href", /auth\/google\/start\?persona=candidate/);
  });

  test("candidate demo dashboard loads application data", async ({ page }) => {
    await page.goto("/candidate?mode=demo");
    await expect(page.getByRole("heading", { name: /candidate dashboard/i })).toBeVisible();
    await expect(page.getByText(/automation controls/i)).toBeVisible({ timeout: 15_000 });
  });

  test("recruiter demo search is interactive", async ({ page }) => {
    await page.goto("/recruiter?mode=demo");
    await expect(page.getByRole("heading", { name: /recruiter search/i })).toBeVisible();
    await page.getByLabel(/search candidates/i).fill("React");
    await expect(page.getByText(/TypeScript, React/i)).toBeVisible({ timeout: 15_000 });
  });

  test("theme selector can switch themes", async ({ page, isMobile }) => {
    await page.goto("/");
    if (isMobile) {
      await page.locator("summary").click();
    }
    const select = page.locator("select").filter({ visible: true });
    await select.selectOption("light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  });
});
