import { randomUUID } from "node:crypto";
import { getPrisma, IdentityRepository } from "@app/db";
import { cookieName } from "@app/shared";
import { expect, test } from "@playwright/test";
import { signSession } from "../../apps/api/src/auth";
import { attachApiBridge } from "./api-bridge";

test.describe("Production-backed E2E flows", () => {
  test("candidate production flow: loads profile, saves dynamic fields, and persists toggles", async ({
    page,
    context,
  }) => {
    const prisma = getPrisma();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    const identity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-cand-${uid}`,
      email: `cand-${uid}@test.local`,
      displayName: `Alice Candidate ${uid}`,
    });
    await identityRepo.setPersona(identity.id, "candidate");

    const profile = await prisma.candidateProfile.findUniqueOrThrow({
      where: { identityId: identity.id },
    });
    await prisma.candidateProfile.update({
      where: { id: profile.id },
      data: { recruiterDiscoverable: false, autoApplyEnabled: false },
    });

    const fieldKey = `e2e_skill_${uid}`;
    const fieldDef = await prisma.profileFieldDefinition.create({
      data: {
        key: fieldKey,
        label: `Skill ${uid}`,
        type: "text",
        visibility: "recruiter_searchable",
        state: "enabled",
        sortOrder: 10,
      },
    });

    const token = await signSession({ identityId: identity.id, persona: "candidate" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: token,
        domain: "127.0.0.1",
        path: "/",
      },
    ]);

    await attachApiBridge(page);
    await page.goto("/candidate?mode=production");

    await expect(page.getByRole("heading", { name: /candidate dashboard/i })).toBeVisible();

    const discoverableToggle = page.locator(
      "label:has-text('Discoverable') input[type='checkbox']",
    );
    await expect(discoverableToggle).toBeVisible();
    await expect(discoverableToggle).not.toBeChecked();

    await discoverableToggle.click();
    await expect(discoverableToggle).toBeChecked();

    await expect
      .poll(
        async () => {
          const updated = await prisma.candidateProfile.findUnique({ where: { id: profile.id } });
          return updated?.recruiterDiscoverable;
        },
        { timeout: 10_000 },
      )
      .toBe(true);

    const autoApplyToggle = page.locator(
      "label:has-text('Auto-apply enabled') input[type='checkbox']",
    );
    await expect(autoApplyToggle).toBeVisible();
    await expect(autoApplyToggle).not.toBeChecked();

    await autoApplyToggle.click();
    await expect(autoApplyToggle).toBeChecked();

    await expect
      .poll(
        async () => {
          const updated = await prisma.candidateProfile.findUnique({ where: { id: profile.id } });
          return updated?.autoApplyEnabled;
        },
        { timeout: 10_000 },
      )
      .toBe(true);

    const fieldInput = page.locator(`input#field-${fieldDef.id}`);
    await expect(fieldInput).toBeVisible();
    await fieldInput.fill("Node.js & Playwright");

    const saveFieldBtn = fieldInput
      .locator("xpath=..")
      .getByRole("button", { name: /save field/i });
    await saveFieldBtn.click();

    await expect(page.getByRole("status")).toContainText(/saved/i, { timeout: 10_000 });

    await expect
      .poll(
        async () => {
          const val = await prisma.candidateFieldValue.findFirst({
            where: { candidateId: profile.id, fieldDefinitionId: fieldDef.id },
          });
          return val?.valueText;
        },
        { timeout: 10_000 },
      )
      .toBe("Node.js & Playwright");
  });

  test("recruiter production flow: searches real DB candidates, hides candidate and persists blacklist", async ({
    page,
    context,
  }) => {
    const prisma = getPrisma();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    const candIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-target-${uid}`,
      email: `target-${uid}@test.local`,
      displayName: `Dev Target ${uid}`,
    });
    await identityRepo.setPersona(candIdentity.id, "candidate");
    const candProfile = await prisma.candidateProfile.findUniqueOrThrow({
      where: { identityId: candIdentity.id },
    });
    await prisma.candidateProfile.update({
      where: { id: candProfile.id },
      data: { recruiterDiscoverable: true },
    });

    const recruiterIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-rec-${uid}`,
      email: `recruiter-${uid}@test.local`,
      displayName: `Bob Recruiter ${uid}`,
    });
    await identityRepo.setPersona(recruiterIdentity.id, "recruiter");
    const recruiterProfile = await prisma.recruiterProfile.findUniqueOrThrow({
      where: { identityId: recruiterIdentity.id },
    });
    await prisma.recruiterProfile.update({
      where: { id: recruiterProfile.id },
      data: {
        organizationName: `Talent Corp ${uid}`,
        approvalStatus: "approved",
      },
    });

    const token = await signSession({ identityId: recruiterIdentity.id, persona: "recruiter" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: token,
        domain: "127.0.0.1",
        path: "/",
      },
    ]);

    await attachApiBridge(page);
    await page.goto("/recruiter?mode=production");

    await expect(page.getByRole("heading", { name: /recruiter search/i })).toBeVisible();

    const searchInput = page.getByLabel(/search candidates/i);
    await searchInput.fill(uid);
    await page.getByRole("button", { name: /^search$/i }).click();

    const candidateCard = page.locator("article", { hasText: `Dev Target ${uid}` });
    await expect(candidateCard).toBeVisible({ timeout: 10_000 });

    const requestVerificationLink = candidateCard.getByRole("link", {
      name: /request verification/i,
    });
    await expect(requestVerificationLink).toBeVisible();
    await expect(requestVerificationLink).toHaveAttribute(
      "href",
      new RegExp(`^/verification/?\\?candidate=${candProfile.id}`),
    );

    const hideButton = candidateCard.getByRole("button", { name: /^hide$/i });
    await hideButton.click();

    await expect(candidateCard).toBeHidden({ timeout: 10_000 });

    await expect
      .poll(
        async () => {
          return await prisma.recruiterCandidateBlacklist.findUnique({
            where: {
              recruiterId_candidateId: {
                recruiterId: recruiterProfile.id,
                candidateId: candProfile.id,
              },
            },
          });
        },
        { timeout: 10_000 },
      )
      .toBeTruthy();
  });

  test("admin moderation flow: displays pending verifiers and updates approval status in DB", async ({
    page,
    context,
  }) => {
    const prisma = getPrisma();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    const adminIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-admin-${uid}`,
      email: `admin-${uid}@test.local`,
      displayName: `Admin User ${uid}`,
    });
    const ownerRole = await prisma.adminRole.upsert({
      where: { name: "system-owner" },
      update: { systemOwner: true },
      create: { name: "system-owner", permissionsText: JSON.stringify(["*"]), systemOwner: true },
    });
    await prisma.adminMembership.upsert({
      where: { identityId_roleId: { identityId: adminIdentity.id, roleId: ownerRole.id } },
      update: {},
      create: { identityId: adminIdentity.id, roleId: ownerRole.id },
    });

    const verifierIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-ver-${uid}`,
      email: `verifier-${uid}@test.local`,
      displayName: `Verifier Org ${uid}`,
    });
    const verifierProfile = await prisma.verifierProfile.create({
      data: {
        identityId: verifierIdentity.id,
        organizationName: `Audit Bureau ${uid}`,
        approvalStatus: "pending",
        supportedLocationsText: JSON.stringify(["India"]),
        supportedCategoriesText: JSON.stringify(["employment"]),
      },
    });

    const token = await signSession({ identityId: adminIdentity.id, persona: "recruiter" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: token,
        domain: "127.0.0.1",
        path: "/",
      },
    ]);

    await attachApiBridge(page);
    await page.goto("/admin/moderation");

    await expect(page.getByRole("heading", { name: /moderation and approvals/i })).toBeVisible();

    const verifierSelect = page.getByLabel(`Verifier status for verifier-${uid}@test.local`);
    await expect(verifierSelect).toBeVisible({ timeout: 10_000 });
    await expect(verifierSelect).toHaveValue("pending");

    await verifierSelect.selectOption("approved");
    await expect(page.getByRole("status")).toContainText(/status updated/i, { timeout: 10_000 });

    await expect
      .poll(
        async () => {
          const updated = await prisma.verifierProfile.findUnique({
            where: { id: verifierProfile.id },
          });
          return updated?.approvalStatus;
        },
        { timeout: 10_000 },
      )
      .toBe("approved");
  });

  test("admin schema flow: submits new profile field and persists in DB", async ({
    page,
    context,
  }) => {
    const prisma = getPrisma();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    const adminIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-schema-admin-${uid}`,
      email: `schema-admin-${uid}@test.local`,
      displayName: `Schema Admin ${uid}`,
    });
    const ownerRole = await prisma.adminRole.upsert({
      where: { name: "system-owner" },
      update: { systemOwner: true },
      create: { name: "system-owner", permissionsText: JSON.stringify(["*"]), systemOwner: true },
    });
    await prisma.adminMembership.upsert({
      where: { identityId_roleId: { identityId: adminIdentity.id, roleId: ownerRole.id } },
      update: {},
      create: { identityId: adminIdentity.id, roleId: ownerRole.id },
    });

    const token = await signSession({ identityId: adminIdentity.id, persona: "recruiter" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: token,
        domain: "127.0.0.1",
        path: "/",
      },
    ]);

    await attachApiBridge(page);
    await page.goto("/admin/schema");

    await expect(page.getByRole("heading", { name: /profile schema/i })).toBeVisible();

    const testKey = `custom.lang_${uid}`;
    await page.locator("input[name='key']").fill(testKey);
    await page.locator("input[name='label']").fill(`Language ${uid}`);
    await page.locator("select[name='state']").selectOption("enabled");
    await page.locator("select[name='type']").selectOption("text");
    await page.locator("select[name='visibility']").selectOption("recruiter_searchable");

    await page.getByRole("button", { name: /create field/i }).click();

    await expect(page.locator(".alert-success")).toContainText(/profile field created/i, {
      timeout: 10_000,
    });

    await expect
      .poll(
        async () => {
          return await prisma.profileFieldDefinition.findUnique({ where: { key: testKey } });
        },
        { timeout: 10_000 },
      )
      .toBeTruthy();

    await expect(page.locator("table")).toContainText(`Language ${uid}`);
  });

  test("authorization boundaries: unauthenticated candidate is rejected with 401 and non-admin is rejected with 403", async ({
    page,
    context,
  }) => {
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    const candIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-e2e-nonadmin-${uid}`,
      email: `nonadmin-${uid}@test.local`,
      displayName: `Regular Candidate ${uid}`,
    });
    await identityRepo.setPersona(candIdentity.id, "candidate");

    await attachApiBridge(page);

    await page.goto("/candidate?mode=production");
    const candAlert = page.locator("div.alert-error");
    await expect(candAlert).toBeVisible({ timeout: 10_000 });
    await expect(candAlert).toContainText(/Authentication required|unauthorized|HTTP 401/i);

    const token = await signSession({ identityId: candIdentity.id, persona: "candidate" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: token,
        domain: "127.0.0.1",
        path: "/",
      },
    ]);

    await page.goto("/admin/moderation");
    const adminAlert = page.locator("div.alert-error");
    await expect(adminAlert).toBeVisible({ timeout: 10_000 });
    await expect(adminAlert).toContainText(/Permission denied|forbidden|HTTP 403/i);
  });

  test("responsive navbar, theme selection, footer and accessibility basics", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");

    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("navigation", { name: /primary navigation/i })).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();

    const footer = page.locator("footer");
    await expect(footer.locator("p")).toContainText(/2026/);

    if (isMobile) {
      const summary = page.locator("summary");
      await expect(summary).toBeVisible();
      await summary.click();
      await expect(page.getByRole("link", { name: "Recruiter", exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole("link", { name: "Recruiter", exact: true })).toBeVisible();
    }

    const select = page.locator("select").filter({ visible: true });
    await select.selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});
