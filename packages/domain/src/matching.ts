import { normalizeDomain, normalizeSearchText } from "./normalization";
import type { CandidatePreferences, JobSnapshot, NormalizedRequirement } from "./types";

export interface CandidateMatchContext {
  candidateId: string;
  preferences: CandidatePreferences;
  normalizedProfile: Record<string, unknown>;
  currentEmployerNames: string[];
  currentEmployerDomains: string[];
}

export interface MatchDecision {
  eligible: boolean;
  reasons: string[];
  matched: string[];
}

export function isJobAllowedByCandidate(
  candidate: CandidateMatchContext,
  job: JobSnapshot,
): MatchDecision {
  const reasons: string[] = [];
  const matched: string[] = [];
  if (!candidate.preferences.autoApplyEnabled) reasons.push("candidate_auto_apply_paused");

  const employer = normalizeSearchText(job.employerName);
  const domain = job.employerDomain ? normalizeDomain(job.employerDomain) : null;
  const blockedEmployers = candidate.preferences.excludedEmployers.map(normalizeSearchText);
  const blockedDomains = candidate.preferences.excludedEmployerDomains.map(normalizeDomain);
  const currentEmployers = candidate.currentEmployerNames.map(normalizeSearchText);
  const currentDomains = candidate.currentEmployerDomains.map(normalizeDomain);

  if (blockedEmployers.includes(employer)) reasons.push("excluded_employer");
  if (domain && blockedDomains.includes(domain)) reasons.push("excluded_employer_domain");
  if (currentEmployers.includes(employer)) reasons.push("current_employer");
  if (domain && currentDomains.includes(domain)) reasons.push("current_employer_domain");

  const title = normalizeSearchText(job.title);
  if (
    candidate.preferences.excludedRoleTerms.some((term) =>
      title.includes(normalizeSearchText(term)),
    )
  ) {
    reasons.push("excluded_role_term");
  }

  if (candidate.preferences.targetRoleFamilies.length > 0) {
    const targetMatch = candidate.preferences.targetRoleFamilies.some((term) =>
      title.includes(normalizeSearchText(term)),
    );
    if (!targetMatch) reasons.push("outside_target_roles");
    else matched.push("target_role");
  }

  return { eligible: reasons.length === 0, reasons, matched };
}

export function evaluateRequirements(
  profile: Record<string, unknown>,
  requirements: NormalizedRequirement[],
): MatchDecision {
  const reasons: string[] = [];
  const matched: string[] = [];

  for (const requirement of requirements) {
    const actual = profile[requirement.fieldKey];
    let ok = false;
    switch (requirement.operator) {
      case "exists":
        ok = actual !== undefined && actual !== null && actual !== "";
        break;
      case "eq":
        ok = normalizeComparable(actual) === normalizeComparable(requirement.value);
        break;
      case "in":
        ok = Array.isArray(requirement.value)
          ? requirement.value.map(normalizeComparable).includes(normalizeComparable(actual))
          : false;
        break;
      case "contains": {
        const needle = normalizeComparable(requirement.value);
        if (Array.isArray(actual)) ok = actual.map(normalizeComparable).includes(needle);
        else ok = normalizeComparable(actual).includes(needle);
        break;
      }
      case "gte":
        ok = toNumber(actual) >= toNumber(requirement.value);
        break;
      case "lte":
        ok = toNumber(actual) <= toNumber(requirement.value);
        break;
      case "between": {
        const [min, max] = Array.isArray(requirement.value) ? requirement.value : [];
        const value = toNumber(actual);
        ok = value >= toNumber(min) && value <= toNumber(max);
        break;
      }
    }
    if (ok) matched.push(requirement.fieldKey);
    else reasons.push(`requirement_failed:${requirement.fieldKey}`);
  }

  return { eligible: reasons.length === 0, reasons, matched };
}

function normalizeComparable(value: unknown): string {
  if (typeof value === "string") return normalizeSearchText(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return value === null || value === undefined ? "" : normalizeSearchText(JSON.stringify(value));
}

function toNumber(value: unknown): number {
  if (typeof value === "number") return value;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}
