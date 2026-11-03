import { z } from "zod";

/**
 * Validates whether a given string is a valid IANA timezone identifier.
 * Requires standard region/city format (e.g. America/New_York, Asia/Kolkata) or UTC/GMT.
 */
export function validateIanaTimezone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  const trimmed = tz.trim();
  if (trimmed === "UTC" || trimmed === "GMT" || trimmed === "Etc/UTC") return true;
  if (!trimmed.includes("/")) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Pattern definitions for identifying unresolved placeholders, TODOs, and bracketed template tags.
 */
const PLACEHOLDER_REGEXES = [
  /\{\{[^{}\n\r]+\}\}/g,
  /\[(?:TODO|insert|company|name|title|link|attach|your|website|role|target|recipient)[^\]\n\r]*\]/gi,
  /<(?:insert|company|name|title|link|recipient|role|target)[^>\n\r]*>/gi,
  /\b(?:TODO|FIXME|TBD)\b/g,
];

/**
 * Scans text and returns an array of unique unresolved placeholders found.
 */
export function detectUnresolvedPlaceholders(text: string): string[] {
  if (!text || typeof text !== "string") return [];
  const found = new Set<string>();

  for (const regex of PLACEHOLDER_REGEXES) {
    const matches = text.match(regex);
    if (matches) {
      for (const match of matches) {
        found.add(match.trim());
      }
    }
  }

  return Array.from(found);
}

export interface SampleRecipient {
  name: string;
  email: string;
  company: string;
  domain: string;
  title: string;
}

export const DEFAULT_SAMPLE_RECIPIENT: SampleRecipient = {
  name: "Alex Rivera",
  email: "alex.rivera@acmecloud.example",
  company: "Acme Cloud",
  domain: "acmecloud.example",
  title: "VP of Engineering",
};

export interface PreviewDraftResult {
  subject: string;
  bodyMarkdown: string;
  placeholders: string[];
  valid: boolean;
}

/**
 * Resolves context placeholders and renders a realistic preview draft matching the execution shape.
 */
export function renderPreviewDraft(input: {
  instructionsMarkdown: string;
  contextText: string;
  sampleRecipient?: SampleRecipient;
}): PreviewDraftResult {
  const recipient = input.sampleRecipient ?? DEFAULT_SAMPLE_RECIPIENT;
  const rawInstructions = input.instructionsMarkdown.trim();
  const rawContext = input.contextText.trim();

  // Substitute known context substitutions
  let body = rawInstructions;

  // Substitute {{USER_CONTEXT}} if present and context is provided
  if (body.includes("{{USER_CONTEXT}}") && rawContext) {
    body = body.replaceAll("{{USER_CONTEXT}}", rawContext);
  }

  // Substitute sample recipient fields if present in user template
  body = body
    .replaceAll("{{NAME}}", recipient.name)
    .replaceAll("{{name}}", recipient.name)
    .replaceAll("{{COMPANY}}", recipient.company)
    .replaceAll("{{company}}", recipient.company)
    .replaceAll("{{TITLE}}", recipient.title)
    .replaceAll("{{title}}", recipient.title)
    .replaceAll("{{DOMAIN}}", recipient.domain)
    .replaceAll("{{domain}}", recipient.domain)
    .replaceAll("{{RECIPIENT_EMAIL}}", recipient.email)
    .replaceAll("{{recipient_email}}", recipient.email);

  // Extract subject if specified in markdown heading or metadata
  let subject = `Connecting with ${recipient.name} at ${recipient.company}`;
  const subjectMatch = body.match(/^#\s+(.+)$/m) || body.match(/^(?:Subject|Re):\s*(.+)$/im);
  if (subjectMatch?.[1]) {
    subject = subjectMatch[1].trim();
  }

  // Scan remaining unresolved placeholders across body and raw context
  const remainingInBody = detectUnresolvedPlaceholders(body);
  const remainingInContext = detectUnresolvedPlaceholders(rawContext);
  const allPlaceholders = Array.from(new Set([...remainingInBody, ...remainingInContext]));

  return {
    subject,
    bodyMarkdown: body,
    placeholders: allPlaceholders,
    valid: allPlaceholders.length === 0 && rawInstructions.length >= 10,
  };
}

export const PromptContextInputSchema = z.object({
  instructionsMarkdown: z
    .string()
    .trim()
    .min(10, { message: "Instructions must be at least 10 characters long" })
    .max(50_000, { message: "Instructions cannot exceed 50,000 characters" }),
  contextText: z
    .string()
    .trim()
    .max(50_000, { message: "Context cannot exceed 50,000 characters" }),
  timezone: z.string().trim().refine(validateIanaTimezone, {
    message: "Must be a valid IANA timezone identifier (e.g. UTC, America/New_York, Asia/Kolkata)",
  }),
});

export type PromptContextInput = z.infer<typeof PromptContextInputSchema>;

export const AutomationToggleSchema = z.object({
  enabled: z.boolean(),
});

export type AutomationToggle = z.infer<typeof AutomationToggleSchema>;

export * from "./outreach/domain-utils";
export * from "./outreach/validation";
export * from "./outreach/pipeline";
export * from "./outreach/ledger";
export * from "./outreach/scheduler";
