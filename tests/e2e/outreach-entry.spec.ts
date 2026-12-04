import { expect, test } from "@playwright/test";

test("new visitor can find outreach setup without selecting a deferred marketplace role", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Connect Gmail", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "Set up your outreach" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2. Connect Gmail sending" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "3. Tell us what you want to achieve" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /candidate|recruiter|verifier/i })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test("all supported themes keep the outreach entry controls visible", async ({
  page,
  isMobile,
}) => {
  await page.goto("/onboarding/");
  for (const theme of ["dracula", "cupcake", "retro", "coffee", "light", "dark"]) {
    const menu = page.getByLabel("Open navigation menu");
    if (isMobile) await menu.click();
    await page.getByRole("combobox", { name: "Theme" }).selectOption(theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    if (isMobile) await menu.click();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
