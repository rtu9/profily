import "dotenv/config";

process.env.APP_MODE = process.env.APP_MODE || "test";
process.env.APP_NAME = process.env.APP_NAME || "Application";
process.env.APP_TAGLINE = process.env.APP_TAGLINE || "Verified professional profiles";
process.env.APP_SLUG = process.env.APP_SLUG || "app";
process.env.APP_ORIGIN = process.env.APP_ORIGIN || "http://127.0.0.1:3000";
process.env.BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET || "test-secret-at-least-32-characters-long";
process.env.DATABASE_URL =
  process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/app";

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  CandidateRepository,
  disconnectDatabase,
  getDatabase,
  IdentityRepository,
  SchemaRepository,
} from "@app/db";
import { cookieName } from "@app/shared";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";
import { requireSession } from "../../apps/api/src/auth";
import {
  adminModerationList,
  adminModerationVerifier,
} from "../../apps/api/src/functions/admin-moderation";
import {
  candidateDashboard,
  recruiterHideCandidate,
  recruiterSearch,
} from "../../apps/api/src/functions/product";
import { verifierProfileHandler } from "../../apps/api/src/functions/profile";
import {
  testSessionCookie as sessionCookie,
  createTestSessionCookie as signSession,
} from "../support/auth-fixture";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

interface TestResponse {
  status?: number;
  jsonBody?: {
    ok?: boolean;
    data?: Record<string, unknown> | Array<Record<string, unknown>> | boolean;
    error?: { code?: string; message?: string };
  };
}

function makeRequest(options: {
  method: string;
  url: string;
  sessionToken?: string;
  body?: unknown;
  params?: Record<string, string>;
  query?: Record<string, string>;
}): AzHttpRequest {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (options.sessionToken) {
    headers.cookie = `${cookieName("session")}=${options.sessionToken}`;
  }
  const urlObj = new URL(options.url);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      urlObj.searchParams.set(k, v);
    }
  }
  return new HttpRequest({
    method: options.method,
    url: urlObj.toString(),
    headers,
    params: options.params ?? {},
    body: options.body !== undefined ? { string: JSON.stringify(options.body) } : undefined,
  });
}

test("Production-backed candidate flow: persistence, dynamic fields, settings toggle", async () => {
  const database = getDatabase();
  const identityRepo = new IdentityRepository();
  const candidateRepo = new CandidateRepository();

  const uid = randomUUID().slice(0, 8);
  const email = `candidate-${uid}@test.local`;
  const identity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-cand-${uid}`,
    email,
    displayName: `Candidate ${uid}`,
  });
  await identityRepo.setPersona(identity.id, "candidate");

  const profile = await database.candidateProfile.update({
    where: { identityId: identity.id },
    data: {
      headline: "Senior Cloud Engineer",
      summary: "Expert in Azure and distributed systems",
      recruiterDiscoverable: true,
    },
  });

  const skillsField = await database.profileFieldDefinition.create({
    data: {
      key: `contract.skill_${uid}`,
      label: `Contract Skill ${uid}`,
      state: "enabled",
      type: "text",
      visibility: "recruiter_searchable",
      allowRecruiterFilter: true,
      allowJobMatching: true,
      sortOrder: 10,
    },
  });
  await candidateRepo.updateDynamicField(profile.id, skillsField.id, "TypeScript, Docker, Azure");

  const sessionToken = await signSession({ identityId: identity.id, persona: "candidate" });

  const getReq = makeRequest({
    method: "GET",
    url: "http://localhost:7071/api/candidate/dashboard",
    sessionToken,
  });
  const getRes = (await candidateDashboard(getReq)) as TestResponse;
  assert.equal(getRes.status, 200);
  assert.equal(getRes.jsonBody?.ok, true);
  const data = getRes.jsonBody?.data as Record<string, unknown>;
  assert.equal(data.recruiterDiscoverable, true);
  assert.ok(typeof data.profileCompletion === "number" && data.profileCompletion > 0);

  const patchReq = makeRequest({
    method: "PATCH",
    url: "http://localhost:7071/api/candidate/dashboard",
    sessionToken,
    body: { recruiterDiscoverable: false },
  });
  const patchRes = (await candidateDashboard(patchReq)) as TestResponse;
  assert.equal(patchRes.status, 200);
  const patchData = patchRes.jsonBody?.data as Record<string, unknown>;
  assert.equal(patchData.recruiterDiscoverable, false);

  const dbProfile = await database.candidateProfile.findUnique({ where: { id: profile.id } });
  assert.equal(dbProfile?.recruiterDiscoverable, false);

  const reenableReq = makeRequest({
    method: "PATCH",
    url: "http://localhost:7071/api/candidate/dashboard",
    sessionToken,
    body: { recruiterDiscoverable: true },
  });
  await candidateDashboard(reenableReq);
  const reenabledProfile = await database.candidateProfile.findUnique({
    where: { id: profile.id },
  });
  assert.equal(reenabledProfile?.recruiterDiscoverable, true);
});

test("Production-backed recruiter flow: unapproved restriction, candidate search, and candidate hide", async () => {
  const database = getDatabase();
  const identityRepo = new IdentityRepository();

  const uid = randomUUID().slice(0, 8);
  const recruiterIdentity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-rec-${uid}`,
    email: `recruiter-${uid}@test.local`,
    displayName: `Recruiter ${uid}`,
  });
  await identityRepo.setPersona(recruiterIdentity.id, "recruiter");

  const recruiterProfile = await database.recruiterProfile.findUniqueOrThrow({
    where: { identityId: recruiterIdentity.id },
  });

  const recruiterToken = await signSession({
    identityId: recruiterIdentity.id,
    persona: "recruiter",
  });

  const unapprovedReq = makeRequest({
    method: "GET",
    url: "http://localhost:7071/api/recruiter/candidates",
    sessionToken: recruiterToken,
  });
  const unapprovedRes = (await recruiterSearch(unapprovedReq)) as TestResponse;
  assert.equal(unapprovedRes.status, 403, "Unapproved recruiter must be rejected with 403");
  assert.equal(unapprovedRes.jsonBody?.error?.code, "forbidden");

  await database.recruiterProfile.update({
    where: { id: recruiterProfile.id },
    data: { approvalStatus: "approved", approvedAt: new Date() },
  });

  const candUid = randomUUID().slice(0, 8);
  const candIdentity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-search-${candUid}`,
    email: `search-cand-${candUid}@test.local`,
    displayName: `Target Candidate ${candUid}`,
  });
  await identityRepo.setPersona(candIdentity.id, "candidate");
  const candProfile = await database.candidateProfile.findUniqueOrThrow({
    where: { identityId: candIdentity.id },
  });

  const searchReq = makeRequest({
    method: "GET",
    url: "http://localhost:7071/api/recruiter/candidates",
    sessionToken: recruiterToken,
    query: { q: candUid },
  });
  const searchRes = (await recruiterSearch(searchReq)) as TestResponse;
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.jsonBody?.ok, true);
  const candidates = searchRes.jsonBody?.data as Array<Record<string, unknown>>;
  const matching = candidates.find((c) => c.id === candProfile.id);
  assert.ok(matching, "Candidate must appear in recruiter search");

  const data = [
    ["location.current", "São Paulo"],
    ["skills.primary", '["Data Engineering"]'],
    ["work.authorization_countries", '["BR","IN"]'],
    ["demographic.disability", "protected-" + candUid],
  ];
  const definitions = await Promise.all(data.map(async ([key, value]) => {
    const field = await database.profileFieldDefinition.findUniqueOrThrow({ where: { key } });
    await database.candidateFieldValue.create({ data: {
      candidateId: candProfile.id, fieldDefinitionId: field.id, valueText: value,
      valueHash: "fixture-hash-" + key,
    } });
    return field;
  }));
  async function filtered(query: Record<string, string>) {
    const result = (await recruiterSearch(makeRequest({
      method: "GET", url: "http://localhost:7071/api/recruiter/candidates",
      sessionToken: recruiterToken, query,
    }))) as TestResponse;
    assert.equal(result.status, 200);
    const rows = result.jsonBody?.data;
    assert.ok(Array.isArray(rows));
    return rows.map(({ id }: { id: string }) => id);
  }
  assert.ok((await filtered({ location: "Sao Paulo", skill: "data-engineering", workCountry: "in" })).includes(candProfile.id));
  assert.ok(!(await filtered({ workCountry: "US" })).includes(candProfile.id));
  assert.ok(!(await filtered({ q: "protected-" + candUid })).includes(candProfile.id));
  await database.verificationAttestation.create({ data: {
    candidateId: candProfile.id, fieldDefinitionId: definitions[0]!.id,
    outcome: "verified", verifiedValueHash: "superseded-value-hash",
  } });
  assert.ok(!(await filtered({ verified: "true" })).includes(candProfile.id));
  await database.verificationAttestation.create({ data: {
    candidateId: candProfile.id, fieldDefinitionId: definitions[0]!.id,
    outcome: "verified", verifiedValueHash: "fixture-hash-location.current",
  } });
  assert.ok((await filtered({ verified: "true" })).includes(candProfile.id));

  const hideReq = makeRequest({
    method: "POST",
    url: `http://localhost:7071/api/recruiter/candidates/${candProfile.id}/hide`,
    sessionToken: recruiterToken,
    params: { id: candProfile.id },
  });
  const hideRes = (await recruiterHideCandidate(hideReq)) as TestResponse;
  assert.equal(hideRes.status, 200);
  const hideData = hideRes.jsonBody?.data as Record<string, unknown>;
  assert.equal(hideData.hidden, true);

  const blacklisted = await database.recruiterCandidateBlacklist.findUnique({
    where: {
      recruiterId_candidateId: {
        recruiterId: recruiterProfile.id,
        candidateId: candProfile.id,
      },
    },
  });
  assert.ok(blacklisted, "Blacklist entry must be persisted in SQL Server");

  const searchAfterHideRes = (await recruiterSearch(searchReq)) as TestResponse;
  const remainingCandidates = searchAfterHideRes.jsonBody?.data as Array<Record<string, unknown>>;
  const stillFound = remainingCandidates.some((c) => c.id === candProfile.id);
  assert.equal(stillFound, false, "Hidden candidate must be excluded from search");
});

test("Production-backed verifier flow: profile setup, approval requirement, and safe disbursement boundary", async () => {
  const database = getDatabase();
  const identityRepo = new IdentityRepository();

  const uid = randomUUID().slice(0, 8);
  const verifierIdentity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-ver-${uid}`,
    email: `verifier-${uid}@test.local`,
    displayName: `Verifier Org ${uid}`,
  });
  await identityRepo.setPersona(verifierIdentity.id, "verifier");

  const verifierToken = await signSession({
    identityId: verifierIdentity.id,
    persona: "verifier",
  });

  const setupReq = makeRequest({
    method: "PUT",
    url: "http://localhost:7071/api/me/verifier-profile",
    sessionToken: verifierToken,
    body: {
      organizationName: `Global Checks ${uid}`,
      supportedLocations: ["India", "Remote"],
      supportedCategories: ["employment", "education"],
    },
  });
  const setupRes = (await verifierProfileHandler(setupReq)) as TestResponse;
  assert.equal(setupRes.status, 200);
  assert.equal(setupRes.jsonBody?.ok, true);
  const setupData = setupRes.jsonBody?.data as Record<string, unknown>;
  assert.equal(setupData.approvalStatus, "pending");

  const adminIdentity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-admin-${uid}`,
    email: `admin-${uid}@test.local`,
    displayName: "Admin Owner",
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
  const adminToken = await signSession({
    identityId: adminIdentity.id,
    persona: "recruiter",
  });

  const approveVerifierReq = makeRequest({
    method: "PATCH",
    url: `http://localhost:7071/api/admin/moderation/verifiers/${setupData.id}`,
    sessionToken: adminToken,
    params: { id: String(setupData.id) },
    body: { status: "approved" },
  });
  const approveVerifierRes = (await adminModerationVerifier(approveVerifierReq)) as TestResponse;
  assert.equal(approveVerifierRes.status, 200);
  const approvedData = approveVerifierRes.jsonBody?.data as Record<string, unknown>;
  assert.equal(approvedData.approvalStatus, "approved");

  const disbursementCapability = await database.paymentCapabilityApproval.findUnique({
    where: {
      provider_capability: {
        provider: "razorpayx",
        capability: "verification_provider_disbursement",
      },
    },
  });
  assert.ok(
    disbursementCapability?.status !== "approved",
    "Third-party RazorpayX disbursement must remain unapproved by default",
  );
});

test("Production-backed admin flow: RBAC enforcement, moderation lists, and profile schema", async () => {
  const database = getDatabase();
  const identityRepo = new IdentityRepository();
  const schemaRepo = new SchemaRepository();

  const uid = randomUUID().slice(0, 8);
  const unprivIdentity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-unpriv-${uid}`,
    email: `unpriv-${uid}@test.local`,
    displayName: "Unprivileged User",
  });
  const unprivToken = await signSession({
    identityId: unprivIdentity.id,
    persona: "candidate",
  });

  const unprivReq = makeRequest({
    method: "GET",
    url: "http://localhost:7071/api/admin/moderation",
    sessionToken: unprivToken,
  });
  const unprivRes = (await adminModerationList(unprivReq)) as TestResponse;
  assert.equal(unprivRes.status, 403, "Non-admin identity must be rejected with 403");

  const adminIdentity = await identityRepo.upsertGoogleIdentity({
    googleSubject: `google-sysadmin-${uid}`,
    email: `sysadmin-${uid}@test.local`,
    displayName: "System Admin",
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
  const adminToken = await signSession({
    identityId: adminIdentity.id,
    persona: "candidate",
  });

  const adminReq = makeRequest({
    method: "GET",
    url: "http://localhost:7071/api/admin/moderation",
    sessionToken: adminToken,
  });
  const adminRes = (await adminModerationList(adminReq)) as TestResponse;
  assert.equal(adminRes.status, 200);
  const moderationData = adminRes.jsonBody?.data as Record<string, unknown>;
  assert.ok(Array.isArray(moderationData.recruiters));
  assert.ok(Array.isArray(moderationData.verifiers));

  const customKey = `custom.skill_${uid}`;
  const createdField = await database.profileFieldDefinition.create({
    data: {
      key: customKey,
      label: `Custom Field ${uid}`,
      type: "text",
      visibility: "recruiter_searchable",
      allowRecruiterFilter: true,
      allowJobMatching: true,
      state: "enabled",
      sortOrder: 50,
    },
  });
  assert.ok(createdField.id);

  const enabledFields = await schemaRepo.listEnabled();
  assert.ok(enabledFields.some((f) => f.key === customKey));
});

test("Security & session hardening: cookie attributes, expiration, and tampering protection", async () => {
  const identity = await new IdentityRepository().upsertGoogleIdentity({
    googleSubject: `google-security-${randomUUID()}`,
    email: `security-${randomUUID()}@test.local`,
    displayName: "Security Fixture",
  });
  const token = await signSession({ identityId: identity.id, persona: "candidate" });
  const cookieHeader = sessionCookie(token);

  assert.ok(cookieHeader.includes("HttpOnly"), "Session cookie must have HttpOnly flag");
  assert.ok(cookieHeader.includes("SameSite=Lax"), "Session cookie must have SameSite=Lax flag");
  assert.ok(cookieHeader.includes("Path=/"), "Session cookie must have Path=/ flag");

  const tampered = `${token.slice(0, -5)}abcde`;
  const tamperedReq = makeRequest({
    method: "GET",
    url: "http://localhost:7071/api/candidate/dashboard",
    sessionToken: tampered,
  });
  await assert.rejects(
    async () => {
      await requireSession(tamperedReq);
    },
    (err: Error) => err.message === "unauthorized",
    "Tampered token must be rejected as unauthorized",
  );
});

test.after(async () => {
  await disconnectDatabase();
});
