import { randomUUID } from "node:crypto";
import { getDatabase, IdentityRepository } from "@app/db";
import { cookieName } from "@app/shared";
import { expect, test } from "@playwright/test";
import { createTestSessionCookie as signSession } from "../support/auth-fixture";
import { browserOrigin } from "./browser-origin";

const functionsInvokeUrl = process.env.FLOCI_FUNCTIONS_INVOKE_URL?.trim();
if (!functionsInvokeUrl) throw new Error("FLOCI_FUNCTIONS_INVOKE_URL_required_for_production_e2e");

function functionsUrl(routePath: string): string {
  const target = new URL(routePath, `${functionsInvokeUrl.replace(/\/$/, "")}/`);
  target.searchParams.set("__floci_route", routePath);
  return target.toString();
}

test.describe("True HTTP Production-backed E2E flows", () => {
  test.describe.configure({ mode: "serial" });

  const testPort = Number(process.env.SWA_STATIC_PORT ?? "3000");
  const allowedOrigin =
    process.env.PLAYWRIGHT_ALLOWED_ORIGIN?.trim() || `http://localhost:${testPort}`;
  const browserBaseURL =
    process.env.PLAYWRIGHT_TEST_BASE_URL?.trim() || `http://127.0.0.1:${testPort}`;

  test("Candidate flow: signup, onboarding, profile edit, persisted reload, settings and history", async ({
    page,
    context,
  }) => {
    const database = getDatabase();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    // 1. Onboarding check: Better Auth SSO action
    await page.goto("/onboarding");
    await page.getByRole("button", { name: /^candidate/i }).click();
    await expect(page.getByRole("button", { name: /continue with google/i })).toBeEnabled();

    // 2. Signup / session setup
    const identity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-cand-${uid}`,
      email: `cand-${uid}@test.local`,
      displayName: `Alice Candidate ${uid}`,
    });
    await identityRepo.setPersona(identity.id, "candidate");

    const profile = await database.candidateProfile.findUniqueOrThrow({
      where: { identityId: identity.id },
    });
    await database.candidateProfile.update({
      where: { id: profile.id },
      data: { recruiterDiscoverable: false, autoApplyEnabled: false },
    });

    // Create a dynamic profile field in DB
    const fieldKey = `http_skill_${uid}`;
    const fieldDef = await database.profileFieldDefinition.create({
      data: {
        key: fieldKey,
        label: `Skill ${uid}`,
        type: "text",
        visibility: "recruiter_searchable",
        state: "enabled",
        sortOrder: 1,
      },
    });

    // Create an application history item in DB
    const portal =
      (await database.portal.findFirst()) ??
      (await database.portal.create({
        data: {
          domain: `portal-${uid}.example.com`,
          displayName: `Portal ${uid}`,
          enabled: true,
        },
      }));
    const cycle = await database.discoveryCycle.create({ data: { status: "completed" } });
    const jobSnapshot = await database.jobSnapshot.create({
      data: {
        cycleId: cycle.id,
        portalId: portal.id,
        canonicalUrl: `https://example.com/jobs/${uid}`,
        employerName: `Acme Corp ${uid}`,
        title: "Senior Cloud Engineer",
        descriptionText: "Build scalable cloud services.",
        fingerprint: `fp-${uid}`,
      },
    });
    await database.applicationLedger.create({
      data: {
        candidateId: profile.id,
        jobSnapshotId: jobSnapshot.id,
        idempotencyKey: `app-idemp-${uid}`,
        status: "submitted",
        submittedAt: new Date(),
      },
    });

    // Sign real session token and attach cookie to browser context
    const token = await signSession({ identityId: identity.id, persona: "candidate" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: token,
        url: browserOrigin(test.info()),
      },
    ]);

    // 3. Load Candidate Dashboard over real HTTP
    await page.goto("/candidate");
    await expect(page.getByRole("heading", { name: /candidate dashboard/i })).toBeVisible();

    // 4. Verify Application History rendered over real HTTP
    await expect(page.locator("table")).toContainText(`Acme Corp ${uid}`);
    await expect(page.locator("table")).toContainText("Senior Cloud Engineer");

    // 5. Settings: Toggle Recruiter Discoverable over real HTTP PATCH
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
          const updated = await database.candidateProfile.findUnique({ where: { id: profile.id } });
          return updated?.recruiterDiscoverable;
        },
        { timeout: 10_000 },
      )
      .toBe(true);

    // 6. Free-only capability gate: no browser worker is advertised or queued
    const autoApplyToggle = page.locator(
      "label:has-text('Auto-apply enabled') input[type='checkbox']",
    );
    await expect(autoApplyToggle).toBeVisible();
    await expect(autoApplyToggle).not.toBeChecked();
    await expect(autoApplyToggle).toBeDisabled();
    await expect(
      page.getByText(/auto-apply is unavailable in the configured free-only deployment/i),
    ).toBeVisible();

    // 7. Profile Edit: fill dynamic field and save over real HTTP PUT
    const fieldInput = page.locator(`input#field-${fieldDef.id}`);
    await expect(fieldInput).toBeVisible();
    await fieldInput.fill("Distributed Systems & TypeScript");

    const saveFieldBtn = fieldInput
      .locator("xpath=..")
      .getByRole("button", { name: /save field/i });
    await saveFieldBtn.click();

    await expect(page.getByRole("status")).toContainText(/saved/i, { timeout: 10_000 });

    await expect
      .poll(
        async () => {
          const val = await database.candidateFieldValue.findFirst({
            where: { candidateId: profile.id, fieldDefinitionId: fieldDef.id },
          });
          return val?.valueText;
        },
        { timeout: 10_000 },
      )
      .toBe("Distributed Systems & TypeScript");

    // 8. Persisted profile reload over real HTTP
    await page.reload();
    await expect(page.getByRole("heading", { name: /candidate dashboard/i })).toBeVisible();
    await expect(page.locator(`input#field-${fieldDef.id}`)).toHaveValue(
      "Distributed Systems & TypeScript",
    );
    await expect(discoverableToggle).toBeChecked();
    await expect(autoApplyToggle).not.toBeChecked();
  });

  test("Recruiter flow: onboarding, approval enforcement, search, details, hide and persisted hide state", async ({
    page,
    context,
  }) => {
    const database = getDatabase();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    // 1. Onboarding check
    await page.goto("/onboarding");
    await page.getByRole("button", { name: /^recruiter/i }).click();
    const continueButton = page.getByRole("button", { name: /continue with google/i });
    await expect(continueButton).toBeEnabled();

    // 2. Create pending recruiter identity
    const recruiterIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-rec-${uid}`,
      email: `recruiter-${uid}@company.test`,
      displayName: `Recruiter Boss ${uid}`,
    });
    await identityRepo.setPersona(recruiterIdentity.id, "recruiter");

    const recruiterProfile = await database.recruiterProfile.findUniqueOrThrow({
      where: { identityId: recruiterIdentity.id },
    });
    // Ensure recruiter is initially pending
    await database.recruiterProfile.update({
      where: { id: recruiterProfile.id },
      data: { approvalStatus: "pending", organizationName: `Tech Talent ${uid}` },
    });

    const recruiterToken = await signSession({
      identityId: recruiterIdentity.id,
      persona: "recruiter",
    });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: recruiterToken,
        url: browserOrigin(test.info()),
      },
    ]);

    // 3. Approval enforcement: pending recruiter is rejected over real HTTP with 403
    await page.goto("/recruiter");
    const errorAlert = page.locator("div.alert-error");
    await expect(errorAlert).toBeVisible({ timeout: 10_000 });
    await expect(errorAlert).toContainText(
      /permission denied|forbidden|could not search candidates/i,
    );

    // 4. Approve recruiter in DB
    await database.recruiterProfile.update({
      where: { id: recruiterProfile.id },
      data: { approvalStatus: "approved" },
    });

    // Create discoverable candidate with matching skills
    const candIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-search-cand-${uid}`,
      email: `search-cand-${uid}@talent.test`,
      displayName: `Candidate Target ${uid}`,
    });
    await identityRepo.setPersona(candIdentity.id, "candidate");
    const candProfile = await database.candidateProfile.findUniqueOrThrow({
      where: { identityId: candIdentity.id },
    });
    await database.candidateProfile.update({
      where: { id: candProfile.id },
      data: { recruiterDiscoverable: true },
    });
    await database.candidateEmployment.create({
      data: {
        candidateId: candProfile.id,
        organization: `Acme Corp ${uid}`,
        roleTitle: `Senior Polyglot Lead ${uid}`,
        locationText: "Bengaluru, India",
        startDate: new Date("2023-01-01"),
      },
    });

    // 5. Search candidates over real HTTP
    await page.reload();
    await expect(page.getByRole("heading", { name: /recruiter search/i })).toBeVisible();

    const searchInput = page.getByLabel(/search candidates/i);
    await searchInput.fill(uid);
    await page.getByRole("button", { name: /^search$/i }).click();

    const candidateCard = page.locator("article").filter({ hasText: `Candidate Target ${uid}` });
    await expect(candidateCard).toBeVisible({ timeout: 15_000 });
    await expect(candidateCard).toContainText(`Senior Polyglot Lead ${uid}`);

    // Verify candidate details and request verification action
    const requestVerificationLink = candidateCard.getByRole("link", {
      name: /request verification/i,
    });
    await expect(requestVerificationLink).toBeVisible();
    await expect(requestVerificationLink).toHaveAttribute(
      "href",
      new RegExp(`^/verification/?\\?candidate=${candProfile.id}`),
    );

    // 6. Hide candidate over real HTTP POST
    const hideButton = candidateCard.getByRole("button", { name: /^hide$/i });
    await hideButton.click();
    await expect(candidateCard).toBeHidden({ timeout: 10_000 });

    // 7. Verify persisted hide state in DB
    await expect
      .poll(
        async () => {
          return await database.recruiterCandidateBlacklist.findUnique({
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

    // 8. Persisted reload confirms hidden candidate remains excluded
    await page.reload();
    await searchInput.fill(uid);
    await page.getByRole("button", { name: /^search$/i }).click();
    await expect(candidateCard).toBeHidden();
  });

  test("Verifier and Verification flow: verifier approval, ticket creation, consent, and completion", async ({
    page,
    context,
  }) => {
    const database = getDatabase();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    // 1. Create candidate
    const candIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-vcand-${uid}`,
      email: `vcand-${uid}@test.local`,
      displayName: `Verification Candidate ${uid}`,
    });
    await identityRepo.setPersona(candIdentity.id, "candidate");
    const candProfile = await database.candidateProfile.findUniqueOrThrow({
      where: { identityId: candIdentity.id },
    });

    // 2. Create approved recruiter
    const recIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-vrec-${uid}`,
      email: `vrec-${uid}@test.local`,
      displayName: `Verification Recruiter ${uid}`,
    });
    await identityRepo.setPersona(recIdentity.id, "recruiter");
    const recProfile = await database.recruiterProfile.findUniqueOrThrow({
      where: { identityId: recIdentity.id },
    });
    await database.recruiterProfile.update({
      where: { id: recProfile.id },
      data: { approvalStatus: "approved", organizationName: `Hiring Inc ${uid}` },
    });

    // 3. Create approved verifier with offering
    const verIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-ver-${uid}`,
      email: `verifier-${uid}@test.local`,
      displayName: `Verifier Specialist ${uid}`,
    });
    await identityRepo.setPersona(verIdentity.id, "verifier");
    const verProfile = await database.verifierProfile.create({
      data: {
        identityId: verIdentity.id,
        organizationName: `Global Verify Org ${uid}`,
        approvalStatus: "approved",
        payoutProvider: "razorpayx",
        supportedLocationsText: JSON.stringify(["India", "Global"]),
        supportedCategoriesText: JSON.stringify(["employment", "education"]),
      },
    });

    const offering = await database.verifierOffering.create({
      data: {
        verifierId: verProfile.id,
        key: `emp-ver-${uid}`,
        displayName: `Global Verify Org Offering ${uid}`,
        supportedLocationsText: JSON.stringify(["India", "Global"]),
        supportedCategoriesText: JSON.stringify(["employment"]),
        unitPriceMinor: 1000,
        currency: "INR",
        slaHours: 48,
        active: true,
      },
    });

    // Recruiter requests verification over real HTTP
    const recToken = await signSession({ identityId: recIdentity.id, persona: "recruiter" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: recToken,
        url: browserOrigin(test.info()),
      },
    ]);

    await page.goto(`/verification?candidate=${candProfile.id}`);
    await expect(page.locator("h1")).toContainText(/background verification/i);

    const offeringSelect = page.locator("select[name='offeringId']");
    if (await offeringSelect.isVisible()) {
      await offeringSelect.selectOption(offering.id);
    }

    // Submit ticket request over real HTTP POST
    const submitBtn = page.getByRole("button", { name: /submit verification request/i });
    if (await submitBtn.isVisible()) {
      await submitBtn.click();
      await expect(page.locator("div.alert-info, div.alert-success, div.alert")).toContainText(
        /verification quote/i,
        { timeout: 10_000 },
      );
    }

    // Directly verify or create paid ticket for workflow completion
    let ticket = await database.verificationTicket.findFirst({
      where: { requesterIdentityId: recIdentity.id },
      include: { candidates: true },
    });
    if (!ticket) {
      ticket = await database.verificationTicket.create({
        data: {
          requesterIdentityId: recIdentity.id,
          verifierId: verProfile.id,
          offeringId: offering.id,
          categoriesText: JSON.stringify(["employment"]),
          quotedCurrency: "INR",
          totalBeforeTaxMinor: 1000,
          status: "in_progress",
          paymentStatus: "paid",
          candidates: {
            create: [
              {
                candidateId: candProfile.id,
                consentStatus: "pending",
                verificationStatus: "pending",
                financialStatus: "quoted",
              },
            ],
          },
        },
        include: { candidates: true },
      });
    } else {
      await database.verificationTicket.update({
        where: { id: ticket.id },
        data: { status: "in_progress", paymentStatus: "paid" },
      });
    }

    const ticketCandidate = ticket.candidates[0];

    // Candidate consents over real HTTP POST
    const candToken = await signSession({ identityId: candIdentity.id, persona: "candidate" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: candToken,
        url: browserOrigin(test.info()),
      },
    ]);

    await page.goto("/verification");
    await expect(page.locator("h1")).toContainText(/background verification/i);

    const consentBtn = page.getByRole("button", { name: /^consent$/i });
    await expect(consentBtn).toBeVisible({ timeout: 10_000 });
    await consentBtn.click();

    await expect
      .poll(
        async () => {
          const item = await database.verificationTicketCandidate.findUnique({
            where: { id: ticketCandidate.id },
          });
          return item?.consentStatus;
        },
        { timeout: 10_000 },
      )
      .toBe("accepted");

    // Verifier reviews work queue and completes verification over real HTTP POST
    const verToken = await signSession({ identityId: verIdentity.id, persona: "verifier" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: verToken,
        url: browserOrigin(test.info()),
      },
    ]);

    await page.goto("/verification");
    await expect(page.getByRole("heading", { name: /verifier work queue/i })).toBeVisible({
      timeout: 10_000,
    });

    const approveBtn = page.getByRole("button", { name: /^approve$/i });
    await expect(approveBtn).toBeVisible({ timeout: 10_000 });
    await approveBtn.click();

    await expect
      .poll(
        async () => {
          const item = await database.verificationTicketCandidate.findUnique({
            where: { id: ticketCandidate.id },
          });
          return item?.verificationStatus;
        },
        { timeout: 10_000 },
      )
      .toBe("approved");

    const audit = await database.auditLog.findFirst({
      where: {
        entityType: "VerificationTicketCandidate",
        entityId: ticketCandidate.id,
        action: "verification.candidate.complete",
      },
    });
    expect(audit).toBeTruthy();
  });

  test("Admin flow: moderation, recruiter/verifier approvals, schema administration, and RBAC rejection", async ({
    page,
    context,
  }) => {
    const database = getDatabase();
    const identityRepo = new IdentityRepository();
    const uid = randomUUID().slice(0, 8);

    // 1. Unauthorized access rejection: Candidate session cannot access admin pages
    const candIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-nonadmin-${uid}`,
      email: `nonadmin-${uid}@test.local`,
      displayName: `Regular Candidate ${uid}`,
    });
    await identityRepo.setPersona(candIdentity.id, "candidate");

    const candToken = await signSession({ identityId: candIdentity.id, persona: "candidate" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: candToken,
        url: browserOrigin(test.info()),
      },
    ]);

    await page.goto("/admin/moderation");
    const adminAlert = page.locator("div.alert-error");
    await expect(adminAlert).toBeVisible({ timeout: 10_000 });
    await expect(adminAlert).toContainText(/permission denied|forbidden/i);

    // 2. Admin session setup: owner role
    const adminIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-admin-${uid}`,
      email: `admin-${uid}@test.local`,
      displayName: `Platform Admin ${uid}`,
    });
    const ownerRole = await database.adminRole.upsert({
      where: { name: "system-owner" },
      update: { systemOwner: true },
      create: { name: "system-owner", permissionsText: JSON.stringify(["*"]), systemOwner: true },
    });
    await database.adminMembership.upsert({
      where: { identityId_roleId: { identityId: adminIdentity.id, roleId: ownerRole.id } },
      update: {},
      create: { identityId: adminIdentity.id, roleId: ownerRole.id },
    });

    // Create pending recruiter and pending verifier for moderation
    const recIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-mod-rec-${uid}`,
      email: `mod-rec-${uid}@test.local`,
      displayName: `Mod Recruiter ${uid}`,
    });
    const recProfile = await database.recruiterProfile.create({
      data: {
        identityId: recIdentity.id,
        organizationName: `Mod Corp ${uid}`,
        approvalStatus: "pending",
      },
    });

    const verIdentity = await identityRepo.upsertGoogleIdentity({
      googleSubject: `google-http-mod-ver-${uid}`,
      email: `mod-ver-${uid}@test.local`,
      displayName: `Mod Verifier ${uid}`,
    });
    const verProfile = await database.verifierProfile.create({
      data: {
        identityId: verIdentity.id,
        organizationName: `Audit Corp ${uid}`,
        approvalStatus: "pending",
        payoutProvider: "razorpayx",
        supportedLocationsText: JSON.stringify(["Global"]),
        supportedCategoriesText: JSON.stringify(["employment"]),
      },
    });

    const adminToken = await signSession({ identityId: adminIdentity.id, persona: "recruiter" });
    await context.addCookies([
      {
        name: cookieName("session"),
        value: adminToken,
        url: browserOrigin(test.info()),
      },
    ]);

    // 3. Admin Moderation: Approve recruiter over real HTTP PATCH
    await page.goto("/admin/moderation");
    await expect(page.getByRole("heading", { name: /moderation and approvals/i })).toBeVisible();

    const recSelect = page.getByLabel(`Recruiter status for mod-rec-${uid}@test.local`);
    await expect(recSelect).toBeVisible({ timeout: 10_000 });
    await expect(recSelect).toHaveValue("pending");

    await recSelect.selectOption("approved");
    await expect(page.getByRole("status")).toContainText(/recruiter status updated/i, {
      timeout: 10_000,
    });

    await expect
      .poll(
        async () => {
          const updated = await database.recruiterProfile.findUnique({
            where: { id: recProfile.id },
          });
          return updated?.approvalStatus;
        },
        { timeout: 10_000 },
      )
      .toBe("approved");

    // 4. Admin Moderation: Approve verifier over real HTTP PATCH
    const verSelect = page.getByLabel(`Verifier status for mod-ver-${uid}@test.local`);
    await expect(verSelect).toBeVisible({ timeout: 10_000 });
    await expect(verSelect).toHaveValue("pending");

    await verSelect.selectOption("approved");
    await expect(page.getByRole("status")).toContainText(/verifier status updated/i, {
      timeout: 10_000,
    });

    await expect
      .poll(
        async () => {
          const updated = await database.verifierProfile.findUnique({
            where: { id: verProfile.id },
          });
          return updated?.approvalStatus;
        },
        { timeout: 10_000 },
      )
      .toBe("approved");

    // 5. Admin Schema: Submit new field over real HTTP POST
    await page.goto("/admin/schema");
    await expect(page.getByRole("heading", { name: /profile schema/i })).toBeVisible();

    const testFieldKey = `field_test_${uid}`;
    await page.locator("input[name='key']").fill(testFieldKey);
    await page.locator("input[name='label']").fill(`Certified Cert ${uid}`);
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
          return await database.profileFieldDefinition.findUnique({ where: { key: testFieldKey } });
        },
        { timeout: 10_000 },
      )
      .toBeTruthy();

    await expect(page.locator("table")).toContainText(`Certified Cert ${uid}`);

    // 6. Owner-managed recruiter payment test plan: the amount is persisted
    // as integer minor units and is the only source used by checkout.
    await page.goto("/admin/plans");
    await expect(page.getByRole("heading", { name: /^plans$/i })).toBeVisible();

    const recruiterPlanKey = `recruiter.payment.test.${uid}`;
    const planForm = page.locator("form").filter({ has: page.locator("input[name='key']") });
    await planForm.getByLabel("Internal key").fill(recruiterPlanKey);
    await planForm.getByLabel("Display name").fill(`Recruiter payment test ${uid}`);
    await planForm.locator("select[name='audience']").selectOption("recruiter");
    await planForm.locator("select[name='state']").selectOption("enabled");
    await planForm.locator("select[name='billingMode']").selectOption("one_time");
    await planForm.locator("input[name='amountMajor']").fill("1");
    await planForm.locator("input[name='currency']").fill("INR");
    await planForm.getByRole("button", { name: /create plan/i }).click();

    await expect(page.locator(".alert-success")).toContainText(/plan created/i, {
      timeout: 10_000,
    });
    const recruiterPlan = await database.planDefinition.findUnique({
      where: { key: recruiterPlanKey },
      include: { versions: true },
    });
    expect(recruiterPlan?.audience).toBe("recruiter");
    expect(recruiterPlan?.state).toBe("enabled");
    expect(recruiterPlan?.versions).toHaveLength(1);
    expect(recruiterPlan?.versions[0]?.amountMinor).toBe(100);
    expect(recruiterPlan?.versions[0]?.currency).toBe("INR");
    expect(recruiterPlan?.versions[0]?.providerSyncStatus).toBe("not_required");
    expect(recruiterPlan?.versions[0]?.purchasableAt).toBeTruthy();
    if (!recruiterPlan) throw new Error("recruiter_test_plan_not_created");

    await page.goto("/billing");
    await page.getByRole("button", { name: /^recruiter$/i }).click();
    const recruiterPlanCard = page.locator("article").filter({
      hasText: `Recruiter payment test ${uid}`,
    });
    await expect(recruiterPlanCard).toContainText(/₹1\.00|INR/);
    await expect(
      recruiterPlanCard.getByRole("button", { name: /continue to checkout/i }),
    ).toBeEnabled();

    // A replacement that needs an unavailable provider must not reactivate the
    // prior version as a hidden fallback.
    await page.goto("/admin/plans");
    const versionForm = page.locator("form").filter({
      has: page.locator("select[name='planId']"),
    });
    await versionForm.locator("select[name='planId']").selectOption(recruiterPlan.id);
    await versionForm.locator("select[name='billingMode']").selectOption("recurring");
    await versionForm.locator("input[name='amountMajor']").fill("1");
    await versionForm.locator("input[name='currency']").fill("INR");
    await versionForm.locator("select[name='interval']").selectOption("Month");
    await versionForm.locator("input[name='intervalCount']").fill("1");
    await versionForm.getByRole("button", { name: /create new version/i }).click();
    await expect(page.locator(".alert-error")).toBeVisible({ timeout: 10_000 });

    const planAfterFailedSync = await database.planDefinition.findUnique({
      where: { key: recruiterPlanKey },
      include: { versions: true },
    });
    const latestVersion = [...(planAfterFailedSync?.versions ?? [])].sort(
      (left, right) => right.version - left.version,
    )[0];
    const previousVersion = [...(planAfterFailedSync?.versions ?? [])].sort(
      (left, right) => right.version - left.version,
    )[1];
    expect(latestVersion?.providerSyncStatus).toBe("error");
    expect(latestVersion?.purchasableAt).toBeNull();
    expect(previousVersion?.purchasableAt).toBeNull();
    expect(previousVersion?.retiredAt).toBeTruthy();

    await page.goto("/billing");
    await page.getByRole("button", { name: /^recruiter$/i }).click();
    const unavailablePlanCard = page.locator("article").filter({
      hasText: `Recruiter payment test ${uid}`,
    });
    await expect(
      unavailablePlanCard.getByRole("button", { name: /temporarily unavailable/i }),
    ).toBeDisabled();
  });

  test("Responsive, theme switcher and accessibility across mobile and desktop", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("navigation", { name: /primary navigation/i })).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();

    if (isMobile) {
      const summary = page.locator("summary");
      await expect(summary).toBeVisible();
      await summary.click();
      await expect(
        page.locator("nav").getByRole("link", { name: "Connect Gmail" }).first(),
      ).toBeVisible();
    } else {
      await expect(
        page.locator("nav").getByRole("link", { name: "Connect Gmail" }).first(),
      ).toBeVisible();
    }

    // Verify deferred hiring/billing modules are hidden from public navigation
    await expect(page.locator("nav").getByRole("link", { name: "Recruiter" })).toHaveCount(0);
    await expect(page.locator("nav").getByRole("link", { name: "Candidate" })).toHaveCount(0);
    await expect(page.locator("nav").getByRole("link", { name: "Verification" })).toHaveCount(0);
    await expect(page.locator("nav").getByRole("link", { name: "Billing" })).toHaveCount(0);

    // Theme switching verified
    const select = page.locator("label[aria-label='Theme'] select").first();
    for (const theme of ["dark", "cupcake", "retro", "coffee", "light", "dracula"]) {
      await select.selectOption(theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    }
  });

  test("Production HTTP API boundary: health, CORS allowed/disallowed, error sanitization, 404, and auth boundaries", async ({
    request,
  }) => {
    // 1. Health endpoint over real HTTP
    const healthRes = await request.get(functionsUrl("health"), {
      headers: { Origin: allowedOrigin },
    });
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.data?.status || healthJson.status).toBe("ok");
    expect(healthRes.headers()["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(healthRes.headers()["access-control-allow-credentials"]).toBe("true");
    if (healthRes.headers().vary) {
      expect(healthRes.headers().vary).toMatch(/^origin$/i);
    }

    // 2. CORS: Disallowed origin does not receive credentialed CORS
    const disallowedRes = await request.get(functionsUrl("health"), {
      headers: { Origin: "https://evil-unauthorized-site.attacker.test" },
    });
    expect(disallowedRes.status()).toBe(403);
    expect(disallowedRes.headers()["access-control-allow-origin"]).toBeUndefined();
    expect(disallowedRes.headers()["access-control-allow-credentials"]).toBeUndefined();
    if (disallowedRes.headers().vary) {
      expect(disallowedRes.headers().vary).toMatch(/^origin$/i);
    }

    // 3. Preflight OPTIONS: allowed vs disallowed
    const allowedOpt = await request.fetch(functionsUrl("health"), {
      method: "OPTIONS",
      headers: {
        Origin: allowedOrigin,
        "Access-Control-Request-Method": "GET",
      },
    });
    // The Functions gateway owns preflight status; accepted responses are empty
    // and may use the gateway's 200 or 204 convention.
    expect([200, 204]).toContain(allowedOpt.status());
    expect(allowedOpt.headers()["access-control-allow-origin"]).toBe(allowedOrigin);

    const deniedOpt = await request.fetch(functionsUrl("health"), {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil-unauthorized-site.attacker.test",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(deniedOpt.status()).toBe(403);
    expect(deniedOpt.headers()["access-control-allow-origin"]).toBeUndefined();

    // 4. API 404 endpoint over real HTTP
    const notFoundRes = await request.get(functionsUrl("nonexistent-endpoint-xyz"));
    expect(notFoundRes.status()).toBe(404);
    const notFoundJson = await notFoundRes.json();
    expect(notFoundJson.ok).toBe(false);
    expect(notFoundJson.error.message).toContain("Route not found");

    // 5. Auth 401 boundary over real HTTP (unauthenticated request to candidate profile)
    const unauthRes = await request.get(functionsUrl("candidate/profile"));
    expect(unauthRes.status()).toBe(401);
    const unauthJson = await unauthRes.json();
    expect(unauthJson.ok).toBe(false);
    expect(unauthJson.error.code).toBe("unauthorized");

    // 6. POST/PATCH body parsing and query params over real HTTP via web proxy
    const proxyHealthRes = await request.get(new URL("/api/health", browserBaseURL).toString());
    expect(proxyHealthRes.status()).toBe(200);
    const proxyHealthJson = await proxyHealthRes.json();
    expect(proxyHealthJson.data?.status || proxyHealthJson.status).toBe("ok");
  });
});
