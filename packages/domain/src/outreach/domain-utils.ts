export const MULTI_PART_TLDS = new Set([
  "co.uk",
  "org.uk",
  "co.in",
  "net.in",
  "org.in",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
  "co.nz",
  "co.za",
  "com.br",
  "com.sg",
  "edu.au",
  "gov.uk",
]);

export function getRegistrableDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

export const TYPO_DOMAINS = new Set<string>([
  "gmai.com",
  "gamil.com",
  "gmial.com",
  "yaho.com",
  "outlok.com",
  "hotmial.com",
  "hotmai.com",
]);

export function isTypoDomain(domain: string): boolean {
  const norm = domain.toLowerCase().trim();
  for (const typo of TYPO_DOMAINS) {
    if (norm === typo || norm.endsWith("." + typo)) {
      return true;
    }
  }
  return false;
}

export const KNOWN_ATS_DOMAINS = new Set([
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "workable.com",
  "workday.com",
  "myworkdayjobs.com",
  "smartrecruiters.com",
  "recruitee.com",
  "bamboohr.com",
  "breezy.hr",
  "jobvite.com",
  "brassring.com",
]);

export function parseAtsCompanySlug(parsedUrl: URL): string | null {
  const host = parsedUrl.hostname.toLowerCase();
  const pathParts = parsedUrl.pathname.split("/").filter(Boolean);

  for (const ats of KNOWN_ATS_DOMAINS) {
    if (host === ats || host.endsWith("." + ats)) {
      if (
        ats === "greenhouse.io" ||
        ats === "lever.co" ||
        ats === "ashbyhq.com" ||
        ats === "workable.com" ||
        ats === "smartrecruiters.com" ||
        ats === "jobvite.com"
      ) {
        if (pathParts.length > 0) {
          return pathParts[0]!.toLowerCase();
        }
      }
      const parts = host.split(".");
      if (parts.length >= 3) {
        return parts[0]!.toLowerCase();
      }
      return "";
    }
  }
  return null;
}

export function classifySourceType(
  url: string,
  company: string,
): "first_party" | "ats_portal" | "third_party" {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "third_party";
  }

  const host = parsed.hostname.toLowerCase();
  const companyTokens = (company.toLowerCase().match(/[a-z0-9]+/g) || []).filter(
    (t) => t.length >= 3,
  );

  // 1. Check ATS portal ownership
  const atsSlug = parseAtsCompanySlug(parsed);
  if (atsSlug !== null) {
    return "ats_portal";
  }

  // 2. Check first-party domain
  const regDomain = getRegistrableDomain(host);
  const domainSlug = regDomain.split(".")[0];
  if (companyTokens.some((tok) => domainSlug?.includes(tok) || tok.includes(domainSlug ?? ""))) {
    return "first_party";
  }

  // 3. First-party community posts
  if (host === "news.ycombinator.com") {
    return "first_party";
  }

  return "third_party";
}
