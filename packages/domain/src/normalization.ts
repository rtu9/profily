const punctuation = /[\u2010-\u2015\-_.@'"`/\\()[\]{}:,;!?]+/g;
const whitespace = /\s+/g;

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(punctuation, " ")
    .replace(whitespace, " ")
    .trim();
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizePhone(value: string): string {
  const trimmed = value.trim();
  const plus = trimmed.startsWith("+") ? "+" : "";
  return plus + trimmed.replace(/\D/g, "");
}

export function normalizeDomain(value: string): string {
  const raw = value.trim().toLowerCase();
  try {
    const url = raw.includes("://") ? new URL(raw) : new URL(`https://${raw}`);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return raw.replace(/^www\./, "").replace(/\/$/, "");
  }
}

export function canonicalizeJobUrl(value: string): string {
  const url = new URL(value);
  url.hash = "";
  const ignored = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "ref",
    "source",
  ];
  for (const key of ignored) url.searchParams.delete(key);
  url.hostname = url.hostname.toLowerCase();
  return url.toString().replace(/\/$/, "");
}

export function stableJobFingerprint(parts: {
  portalId: string;
  externalId?: string | null;
  canonicalUrl: string;
  employerName: string;
  title: string;
}): string {
  const source = parts.externalId
    ? `${parts.portalId}|id:${parts.externalId}`
    : `${parts.portalId}|url:${canonicalizeJobUrl(parts.canonicalUrl)}|${normalizeSearchText(parts.employerName)}|${normalizeSearchText(parts.title)}`;
  let hash = 2166136261;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `job_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
