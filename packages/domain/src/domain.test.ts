import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateNonOverlappingExperienceYears,
  canRecruiterFilterField,
  extractExperienceRequirements,
  makeApplicationIdempotencyKey,
  normalizeSearchText,
  prioritizeSharedCandidates,
  rankCandidates,
} from "./index";

test("normalization collapses common punctuation and case", () => {
  assert.equal(normalizeSearchText("SaaS / Node.JS—API"), "saas node js api");
});

test("experience parser handles zero-to-two years", () => {
  const requirements = extractExperienceRequirements(
    "Candidates with 0-2 years of experience are welcome.",
  );
  assert.equal(requirements[0]?.fieldKey, "computed.years_experience");
  assert.deepEqual(requirements[0]?.value, [0, 2]);
});

test("experience calculation does not double count overlapping employment", () => {
  const years = calculateNonOverlappingExperienceYears(
    [
      { startDate: new Date("2020-01-01"), endDate: new Date("2021-01-01") },
      { startDate: new Date("2020-06-01"), endDate: new Date("2021-06-01") },
    ],
    new Date("2021-06-01"),
  );
  assert.ok(years > 1.4 && years < 1.5);
});

test("protected profile fields cannot be recruiter filters", () => {
  assert.equal(
    canRecruiterFilterField({
      id: "race",
      key: "demographic.race",
      label: "Race",
      state: "enabled",
      type: "select",
      visibility: "protected",
      allowRecruiterFilter: true,
      allowJobMatching: false,
      options: ["Decline to answer"],
      sortOrder: 1,
    }),
    false,
  );
});

test("shared queue gives never-applied candidates first priority", () => {
  const ordered = prioritizeSharedCandidates([
    { candidateId: "recent", queueMode: "shared", lastApplicationAt: new Date("2026-09-10") },
    { candidateId: "never", queueMode: "shared", lastApplicationAt: null },
    { candidateId: "personal", queueMode: "personal", lastApplicationAt: null },
  ]);
  assert.deepEqual(
    ordered.map((value) => value.candidateId),
    ["never", "recent"],
  );
});

test("ranking penalizes recently contacted candidates", () => {
  const ranked = rankCandidates(
    [
      {
        candidateId: "fresh",
        keywordScore: 0.8,
        structuredMatchScore: 0.9,
        currentVerificationRatio: 1,
        lastRecruiterContactAt: null,
      },
      {
        candidateId: "contacted",
        keywordScore: 0.8,
        structuredMatchScore: 0.9,
        currentVerificationRatio: 1,
        lastRecruiterContactAt: new Date("2026-09-10"),
      },
    ],
    new Date("2026-09-10"),
  );
  assert.equal(ranked[0]?.candidateId, "fresh");
});

test("application idempotency key is stable", () => {
  assert.equal(makeApplicationIdempotencyKey("c1", "j1", 4), "c1:j1:v4");
});
