import { classifySourceType, getRegistrableDomain, isTypoDomain } from "./domain-utils";
import { z } from "zod";
import { detectUnresolvedPlaceholders } from "../outreach";

export const EMAIL_RE =
  /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
export const SOURCE_ID_RE = /^R[0-9]{3}$/;

export interface WebSource {
  id: string; // e.g. "R001"
  title: string;
  url: string;
  content: string;
  snippet?: string | undefined;
  publishedDate?: string | undefined;
}

export interface RawCandidateDraft {
  company: string;
  recipient_name: string;
  recipient_email: string;
  role_or_signal: string;
  fit_reason: string;
  role_source_id: string;
  contact_source_id: string;
  subject: string;
  body_text: string;
  verbatim_evidence_excerpt: string;
  exact_source_url?: string;
  source_type?: "first_party" | "third_party" | "ats_portal";
}

export interface ValidatedCandidateDraft extends RawCandidateDraft {
  role_source_url: string;
  contact_source_url: string;
  role_source_title: string;
  contact_source_title: string;
  source_type: "first_party" | "third_party" | "ats_portal";
  contact_status: "published_exactly" | "source_corroborated";
}

export interface SuppressionEntry {
  email?: string | null;
  domain?: string | null;
}

export function isDomainMismatch(email: string, company: string): boolean {
  const parts = email.split("@");
  if (parts.length !== 2) return true;
  const domain = parts[1]!.toLowerCase().trim();
  if (isTypoDomain(domain)) return true;

  const consumerDomains = new Set([
    "gmail.com",
    "yahoo.com",
    "outlook.com",
    "hotmail.com",
    "icloud.com",
    "proton.me",
    "protonmail.com",
  ]);
  const companyTokens = (company.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
    (t) => t.length >= 3,
  );
  const primaryCompanyToken = companyTokens[0];

  if (consumerDomains.has(domain)) {
    if (primaryCompanyToken === "google" && domain === "gmail.com") return false;
    return true;
  }

  const domainName = domain.split(".")[0];
  if (
    primaryCompanyToken &&
    !domainName?.includes(primaryCompanyToken) &&
    !primaryCompanyToken.includes(domainName ?? "")
  ) {
    const anyMatch = companyTokens.some(
      (t) => t.length >= 3 && (domainName?.includes(t) || t.includes(domainName ?? "")),
    );
    if (!anyMatch) {
      return true;
    }
  }

  return false;
}

function sourceText(source: WebSource): string {
  return [source.title || "", source.content || "", source.snippet || ""].join("\n");
}

export interface BatchValidationResult {
  accepted: ValidatedCandidateDraft[];
  rejected: Array<{
    candidate: Partial<RawCandidateDraft>;
    reason: string;
  }>;
  errors: string[];
}

/**
 * Deterministically validates candidate outreach drafts produced by the LLM
 * against retrieved web sources, schema invariants, placeholder policies,
 * deduplication, and suppression lists.
 */
export function validateDraftBatch(input: {
  batch: unknown;
  sources: WebSource[];
  maxCandidates?: number | undefined;
  suppressions?: SuppressionEntry[] | undefined;
  existingContactEmails?: Set<string> | undefined;
}): BatchValidationResult {
  const errors: string[] = [];
  const accepted: ValidatedCandidateDraft[] = [];
  const rejected: Array<{ candidate: Partial<RawCandidateDraft>; reason: string }> = [];

  const maxCandidates = input.maxCandidates ?? 50;
  const sources = input.sources;
  const sourceMap = new Map<string, WebSource>();
  for (const s of sources) {
    if (s.id) {
      sourceMap.set(s.id, s);
    }
  }

  if (typeof input.batch !== "object" || input.batch === null) {
    return { accepted: [], rejected: [], errors: ["Batch output is not an object"] };
  }

  const rawEmails = (input.batch as { emails?: unknown }).emails;
  if (!Array.isArray(rawEmails)) {
    return { accepted: [], rejected: [], errors: ["Batch output missing 'emails' array"] };
  }

  let candidates = rawEmails;
  if (maxCandidates > 0 && candidates.length > maxCandidates) {
    errors.push(`Candidate count exceeds max limit of ${maxCandidates}, truncating`);
    candidates = candidates.slice(0, maxCandidates);
  }

  const seenEmails = new Set<string>();
  const seenCompanies = new Set<string>();
  const seenPairs = new Set<string>();

  // Normalize suppressions
  const suppressedEmails = new Set<string>();
  const suppressedDomains = new Set<string>();
  if (input.suppressions) {
    for (const sup of input.suppressions) {
      if (sup.email) suppressedEmails.add(sup.email.toLowerCase().trim());
      if (sup.domain) suppressedDomains.add(sup.domain.toLowerCase().trim());
    }
  }

  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i] as Record<string, unknown>;
    const prefix = `Candidate ${i + 1}`;

    if (typeof item !== "object" || item === null) {
      rejected.push({ candidate: {}, reason: `${prefix} is not an object` });
      continue;
    }

    const requiredFields = [
      "company",
      "recipient_name",
      "recipient_email",
      "role_or_signal",
      "fit_reason",
      "role_source_id",
      "contact_source_id",
      "subject",
      "body_text",
      "verbatim_evidence_excerpt",
    ];

    const missing = requiredFields.filter(
      (k) => typeof item[k] !== "string" || !(item[k] as string).trim(),
    );

    if (missing.length > 0) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} missing required fields: ${missing.join(", ")}`,
      });
      continue;
    }

    const rawEmail = (item["recipient_email"] as string).trim().toLowerCase();
    if (!EMAIL_RE.test(rawEmail)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} invalid email format: ${rawEmail}`,
      });
      continue;
    }

    const emailDomain = rawEmail.split("@")[1] || "";
    if (isTypoDomain(emailDomain)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} domain is a recognized typo domain: ${emailDomain}`,
      });
      continue;
    }

    // Suppression check
    if (suppressedEmails.has(rawEmail) || suppressedDomains.has(emailDomain)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} recipient ${rawEmail} is on the suppression/opt-out list`,
      });
      continue;
    }

    // Existing contact deduplication check
    if (input.existingContactEmails?.has(rawEmail)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} recipient ${rawEmail} was already contacted or queued for this tenant`,
      });
      continue;
    }

    const company = (item["company"] as string).trim();
    const subject = (item["subject"] as string).trim();
    const bodyText = (item["body_text"] as string).trim();
    const roleId = (item["role_source_id"] as string).trim();
    const contactId = (item["contact_source_id"] as string).trim();
    const verbatimExcerpt = (item["verbatim_evidence_excerpt"] as string).trim();

    // Length checks
    if (company.length > 160) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} company name exceeds 160 characters`,
      });
      continue;
    }
    if (subject.length < 3 || subject.length > 140) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} subject length outside allowed range (3-140 chars)`,
      });
      continue;
    }
    if (bodyText.length < 40 || bodyText.length > 3500) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} body length outside allowed range (40-3500 chars)`,
      });
      continue;
    }

    // Unresolved placeholder check
    const subjectPlaceholders = detectUnresolvedPlaceholders(subject);
    const bodyPlaceholders = detectUnresolvedPlaceholders(bodyText);
    if (subjectPlaceholders.length > 0 || bodyPlaceholders.length > 0) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} contains unresolved placeholders: ${[...subjectPlaceholders, ...bodyPlaceholders].join(", ")}`,
      });
      continue;
    }

    // Greeting check
    if (!/^(?:Hi|Hello|Dear)\b/i.test(bodyText)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} body text must begin with a polite greeting (Hi, Hello, or Dear)`,
      });
      continue;
    }

    // Source traceability check
    if (!SOURCE_ID_RE.test(roleId) || !sourceMap.has(roleId)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} role_source_id '${roleId}' does not identify a retrieved web source`,
      });
      continue;
    }

    if (!SOURCE_ID_RE.test(contactId) || !sourceMap.has(contactId)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} contact_source_id '${contactId}' does not identify a retrieved web source`,
      });
      continue;
    }

    const roleSource = sourceMap.get(roleId)!;
    const contactSource = sourceMap.get(contactId)!;

    // Contact source must be HTTPS
    if (!roleSource.url.startsWith("https://") || !contactSource.url.startsWith("https://")) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} source URL must be HTTPS`,
      });
      continue;
    }

    // Exact email literal check in source content
    const sourceFullText = sourceText(contactSource).toLowerCase();
    if (!sourceFullText.includes(rawEmail)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} recipient email '${rawEmail}' is not literally present in contact source ${contactId}`,
      });
      continue;
    }

    // Verbatim excerpt check
    if (!verbatimExcerpt.toLowerCase().includes(rawEmail)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} verbatim_evidence_excerpt must contain the recipient email '${rawEmail}'`,
      });
      continue;
    }

    // Domain mismatch check
    if (isDomainMismatch(rawEmail, company)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} email domain '${emailDomain}' does not match company '${company}'`,
      });
      continue;
    }

    // In-batch deduplication
    const companyKey = company.toLowerCase().split(/\s+/).join(" ");
    const pairKey = `${rawEmail}|${subject.toLowerCase().trim()}`;
    if (seenEmails.has(rawEmail) || seenCompanies.has(companyKey) || seenPairs.has(pairKey)) {
      rejected.push({
        candidate: item as Partial<RawCandidateDraft>,
        reason: `${prefix} duplicates another candidate in the same batch`,
      });
      continue;
    }

    seenEmails.add(rawEmail);
    seenCompanies.add(companyKey);
    seenPairs.add(pairKey);

    const calculatedType = classifySourceType(contactSource.url, company);
    const sourceType =
      calculatedType === "first_party"
        ? "first_party"
        : calculatedType === "ats_portal"
          ? "ats_portal"
          : "third_party";

    accepted.push({
      company,
      recipient_name: (item["recipient_name"] as string).trim(),
      recipient_email: rawEmail,
      role_or_signal: (item["role_or_signal"] as string).trim(),
      fit_reason: (item["fit_reason"] as string).trim(),
      role_source_id: roleId,
      contact_source_id: contactId,
      subject,
      body_text: bodyText,
      verbatim_evidence_excerpt: verbatimExcerpt,
      exact_source_url: contactSource.url,
      role_source_url: roleSource.url,
      contact_source_url: contactSource.url,
      role_source_title: roleSource.title,
      contact_source_title: contactSource.title,
      source_type: sourceType,
      contact_status: "published_exactly",
    });
  }

  return { accepted, rejected, errors };
}
