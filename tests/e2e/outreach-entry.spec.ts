import { expect, test } from "@playwright/test";

test("new visitor can find outreach setup without selecting a deferred marketplace role", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Connect Gmail", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Set up your outreach" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2. Connect Gmail sending" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "3. Tell us what you want to achieve" })).toBeVisible();
  await expect(page.getByRole("button", { name: /candidate|recruiter|verifier/i })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
