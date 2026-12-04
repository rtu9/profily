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

test("unavailable send activity blocks draft actions until a successful refresh", async ({ page }) => {
  const emptyCollections: Record<string, object> = {
    drafts: { drafts: [] },
    runs: { runs: [] },
    suppressions: { suppressions: [] },
    ledger: { ledger: [] },
    quota: {
      sends: { used: 0, limit: 3, remaining: 3 },
      research: { used: 0, limit: 2, remaining: 2 },
    },
  };
  let ledgerAvailable = false;
  await page.route("**/api/me/outreach/*", async (route) => {
    const resource = new URL(route.request().url()).pathname.split("/").at(-1) ?? "";
    const data = emptyCollections[resource];
    if (resource === "ledger" && !ledgerAvailable) {
      await route.fulfill({ status: 503, json: { error: { message: "Temporarily unavailable" } } });
    } else if (data) {
      await route.fulfill({ json: { data } });
    } else {
      await route.abort();
    }
  });
  await page.goto("/drafts/");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not load your outreach workspace" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Run Research" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Sign in on Onboarding" })).toHaveCount(0);
  ledgerAvailable = true;
  await page.getByRole("button", { name: "Refresh outreach" }).click();
  await expect(page.getByRole("button", { name: "Run Research" })).toBeEnabled();
  await expect(page.getByText("Daily Sends: 0 / 3")).toBeVisible();
});
