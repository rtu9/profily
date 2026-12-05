import { randomUUID } from "node:crypto";
import { getDatabase, IdentityRepository } from "@app/db";
import { cookieName } from "@app/shared";
import { expect, test } from "@playwright/test";
import { createTestSessionCookie } from "../support/auth-fixture";
import { browserOrigin } from "./browser-origin";

async function authorizedSession(
  persona: "candidate" | "recruiter",
): Promise<{ name: string; value: string }> {
  const uid = randomUUID().slice(0, 8);
  const identity = await new IdentityRepository().upsertGoogleIdentity({
    googleSubject: `google-smoke-${persona}-${uid}`,
    email: `smoke-${persona}-${uid}@test.local`,
    displayName: `CI ${persona} ${uid}`,
  });
  await new IdentityRepository().setPersona(identity.id, persona);
  if (persona === "recruiter") {
    await getDatabase().recruiterProfile.update({
      where: { identityId: identity.id },
      data: { approvalStatus: "approved", approvedAt: new Date() },
    });
  }
  return {
    name: cookieName("session"),
    value: await createTestSessionCookie({ identityId: identity.id, persona }),
  };
}

test.describe("Platform smoke tests", () => {
  test("home exposes primary navigation and footer", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("link", { name: /connect gmail/i }).first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: /primary navigation/i })).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
  });

  test("outreach onboarding exposes the Better Auth Google SSO action", async ({ page }) => {
    await page.goto("/onboarding");
    await expect(page.getByRole("button", { name: /^candidate/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /continue with google/i })).toBeEnabled();
  });

  test("authorized candidate dashboard loads the live API path", async ({
    page,
    context,
  }, testInfo) => {
    const session = await authorizedSession("candidate");
    await context.addCookies([{ ...session, url: browserOrigin(testInfo) }]);
    await page.goto("/candidate");
    await expect(page.getByRole("heading", { name: /candidate dashboard/i })).toBeVisible();
    await expect(page.getByText(/automation controls/i)).toBeVisible({ timeout: 15_000 });
  });

  test("authorized recruiter search uses the live API path", async ({
    page,
    context,
  }, testInfo) => {
    const session = await authorizedSession("recruiter");
    await context.addCookies([{ ...session, url: browserOrigin(testInfo) }]);
    await page.goto("/recruiter");
    await expect(page.getByRole("heading", { name: /recruiter search/i })).toBeVisible();
    await page.getByLabel(/search candidates/i).fill(`no-match-${randomUUID()}`);
    await page.getByRole("button", { name: /^search$/i }).click();
    await expect(page.getByText(/no matching candidates/i)).toBeVisible({ timeout: 15_000 });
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
