import { normalizeSearchText } from "./normalization";
import type { NormalizedRequirement } from "./types";

const experiencePatterns = [
  /(?:experience|years?|yrs?|yoe)\s*[:-]?\s*(\d+(?:\.\d+)?)\s*(?:to|-|–|—)\s*(\d+(?:\.\d+)?)/gi,
  /(\d+(?:\.\d+)?)\s*(?:to|-|–|—)\s*(\d+(?:\.\d+)?)\s*(?:years?|yrs?)(?:\s+of\s+experience)?/gi,
  /(?:minimum|min\.?|at\s+least)\s+(\d+(?:\.\d+)?)\s*(?:years?|yrs?)/gi,
];

export function extractExperienceRequirements(text: string): NormalizedRequirement[] {
  const found: NormalizedRequirement[] = [];
  for (const pattern of experiencePatterns) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const first = Number(match[1]);
      const second = match[2] ? Number(match[2]) : undefined;
      if (!Number.isFinite(first)) continue;
      if (second !== undefined && Number.isFinite(second)) {
        found.push({
          fieldKey: "computed.years_experience",
          operator: "between",
          value: [Math.min(first, second), Math.max(first, second)],
          sourceText: match[0].slice(0, 500),
          confidence: 0.98,
          extractor: "deterministic",
        });
      } else {
        found.push({
          fieldKey: "computed.years_experience",
          operator: "gte",
          value: first,
          sourceText: match[0].slice(0, 500),
          confidence: 0.96,
          extractor: "deterministic",
        });
      }
    }
  }
  return dedupeRequirements(found);
}

export function matchKnownTerms(
  text: string,
  fieldKey: string,
  dictionary: Record<string, string[]>,
): NormalizedRequirement[] {
  const normalized = ` ${normalizeSearchText(text)} `;
  const matches: NormalizedRequirement[] = [];
  for (const [canonical, aliases] of Object.entries(dictionary)) {
    const terms = [canonical, ...aliases].map(normalizeSearchText).filter(Boolean);
    if (terms.some((term) => normalized.includes(` ${term} `))) {
      matches.push({
        fieldKey,
        operator: "contains",
        value: canonical,
        sourceText: canonical,
        confidence: 0.9,
        extractor: "deterministic",
      });
    }
  }
  return matches;
}

export function dedupeRequirements(requirements: NormalizedRequirement[]): NormalizedRequirement[] {
  const seen = new Set<string>();
  return requirements.filter((requirement) => {
    const key = `${requirement.fieldKey}|${requirement.operator}|${JSON.stringify(requirement.value)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
