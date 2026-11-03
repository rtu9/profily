import type { AiCompletionPort } from "../ai";
import {
  type BatchValidationResult,
  type RawCandidateDraft,
  type SuppressionEntry,
  type ValidatedCandidateDraft,
  type WebSource,
  validateDraftBatch,
} from "./validation";

export interface ResearchPlanInput {
  instructionsMarkdown: string;
  contextText: string;
  maxQueries?: number;
}

/**
 * Plans bounded public search queries derived from user's generic task
 * instructions and context. Bounded to a strict maximum (default 2, cap 3).
 */
export function planResearchQueries(input: ResearchPlanInput): string[] {
  const maxQueries = Math.min(Math.max(input.maxQueries ?? 2, 1), 3);
  const combined = `${input.instructionsMarkdown}\n${input.contextText}`.trim();

  const lines = combined
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const queries: string[] = [];

  // Look for target role / company / domain mentions
  const roleMatch = combined.match(
    /(?:reach out to|contact|find|seeking|looking for)\s+([^.,;\n]{3,60})/i,
  );
  const companyMatch = combined.match(/(?:at|company|org|companies)\s+([^.,;\n]{3,50})/i);

  if (roleMatch?.[1]) {
    const role = roleMatch[1].replace(/["']/g, "").trim();
    queries.push(`${role} contact email`);
  }

  if (companyMatch?.[1]) {
    const company = companyMatch[1].replace(/["']/g, "").trim();
    queries.push(`${company} leadership team contact`);
  }

  // If no specific patterns matched, extract significant keywords from first non-empty line
  if (queries.length === 0 && lines.length > 0) {
    const firstLine = lines[0]!.replace(/[#*_`]/g, "").trim();
    const cleanWords = firstLine.split(/\s+/).slice(0, 6).join(" ");
    if (cleanWords.length >= 5) {
      queries.push(`${cleanWords} contact`);
    }
  }

  // Ensure at least one query
  if (queries.length === 0) {
    queries.push("engineering leadership contact email");
  }

  return Array.from(new Set(queries)).slice(0, maxQueries);
}

export function buildDraftPrompt(input: {
  instructionsMarkdown: string;
  contextText: string;
  sources: WebSource[];
}): { system: string; user: string } {
  const system = `You are a professional outreach assistant. Your job is to draft personalized, one-to-one outreach emails based on retrieved web sources.

STRICT INVARIANTS:
1. You must output ONLY a valid JSON object matching this schema:
{
  "emails": [
    {
      "company": "string (1-160 chars)",
      "recipient_name": "string (1-120 chars)",
      "recipient_email": "valid email format",
      "role_or_signal": "string (1-800 chars)",
      "fit_reason": "string (1-800 chars)",
      "role_source_id": "R001",
      "contact_source_id": "R001",
      "subject": "string (3-140 chars)",
      "body_text": "string (40-3500 chars)",
      "verbatim_evidence_excerpt": "exact excerpt containing the recipient_email verbatim"
    }
  ]
}
2. EVIDENCE REQUIREMENT: You MUST NOT invent, guess, or synthesize any email address. The recipient_email MUST literally appear in the content of contact_source_id.
3. verbatim_evidence_excerpt MUST be an exact quote from the source text containing recipient_email. If no verified email is present in the source, DO NOT draft an email for that lead.
4. NO PLACEHOLDERS: Do NOT include any placeholders such as [TODO:...], <insert...>, [name], [company], TODO, FIXME, or {{...}}. All names and companies must be fully resolved.
5. GREETING: body_text must begin with a polite greeting (e.g. "Hi Alex," or "Hello Sarah,").
6. RELEVANCE: Each message must be individually relevant and mention the company or context.
7. Return ONLY JSON. Do not add markdown backticks, explanations, or preface text.`;

  const sourcesFormatted = input.sources
    .map(
      (s) =>
        `[Source ${s.id}]\nTitle: ${s.title}\nURL: ${s.url}\nContent:\n${s.content.slice(0, 3000)}\n`,
    )
    .join("\n---\n\n");

  const user = `User Instructions:\n${input.instructionsMarkdown}\n\nUser Context:\n${input.contextText || "None provided"}\n\nRetrieved Web Sources:\n${sourcesFormatted}\n\nDraft individualized candidate outreach emails based strictly on the retrieved sources above.`;

  return { system, user };
}

export interface PipelineExecutionOptions {
  instructionsMarkdown: string;
  contextText: string;
  searchPort: {
    search(input: { query: string; maxResults?: number }): Promise<WebSource[]>;
  };
  aiPort: AiCompletionPort;
  maxCandidates?: number;
  suppressions?: SuppressionEntry[];
  existingContactEmails?: Set<string>;
}

export interface PipelineExecutionResult {
  queries: string[];
  sources: WebSource[];
  validation: BatchValidationResult;
  stage: "planning" | "researching" | "drafting" | "validating" | "completed";
}

/**
 * Executes the generic, staged research-to-draft pipeline:
 * 1. Plan bounded search queries
 * 2. Search web sources and normalize identifiers (R001, R002, ...)
 * 3. Generate structured drafts using AgentOrbit AI Port
 * 4. Deterministically validate drafts, contact evidence, placeholders, and suppressions
 */
export async function executeOutreachPipeline(
  options: PipelineExecutionOptions,
): Promise<PipelineExecutionResult> {
  // Stage 1: Planning
  let stage: PipelineExecutionResult["stage"] = "planning";
  const queries = planResearchQueries({
    instructionsMarkdown: options.instructionsMarkdown,
    contextText: options.contextText,
  });

  // Stage 2: Researching
  stage = "researching";
  const allSources: WebSource[] = [];
  const seenUrls = new Set<string>();
  let sourceIndex = 1;

  for (const q of queries) {
    const rawResults = await options.searchPort.search({ query: q, maxResults: 5 });
    for (const res of rawResults) {
      if (res.url && !seenUrls.has(res.url)) {
        seenUrls.add(res.url);
        allSources.push({
          ...res,
          id: `R${String(sourceIndex).padStart(3, "0")}`,
        });
        sourceIndex++;
      }
    }
  }

  if (allSources.length === 0) {
    return {
      queries,
      sources: [],
      validation: {
        accepted: [],
        rejected: [],
        errors: ["No web sources found for planned queries"],
      },
      stage: "completed",
    };
  }

  // Stage 3: Drafting
  stage = "drafting";
  const prompt = buildDraftPrompt({
    instructionsMarkdown: options.instructionsMarkdown,
    contextText: options.contextText,
    sources: allSources,
  });

  const completion = await options.aiPort.complete({
    system: prompt.system,
    user: prompt.user,
    maxTokens: 4000,
  });

  let rawJson: unknown;
  try {
    const cleanContent = completion.content
      .replace(/^```json\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    rawJson = JSON.parse(cleanContent);
  } catch (err) {
    throw new Error(
      `AI completion returned malformed JSON: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // Stage 4: Validating
  stage = "validating";
  const validation = validateDraftBatch({
    batch: rawJson,
    sources: allSources,
    maxCandidates: options.maxCandidates,
    suppressions: options.suppressions,
    existingContactEmails: options.existingContactEmails,
  });

  stage = "completed";
  return {
    queries,
    sources: allSources,
    validation,
    stage,
  };
}
