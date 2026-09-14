import type { CandidateRankInput, CandidateRankResult } from "./types";

const DAY_MS = 86_400_000;

export function rankCandidates(
  candidates: CandidateRankInput[],
  now = new Date(),
): CandidateRankResult[] {
  return candidates
    .map((candidate) => {
      const reasons: string[] = [];
      const keyword = clamp(candidate.keywordScore);
      const structured = clamp(candidate.structuredMatchScore);
      const verification = clamp(candidate.currentVerificationRatio);
      let contactPenalty = 0;
      if (candidate.lastRecruiterContactAt) {
        const days = Math.max(
          0,
          (now.getTime() - candidate.lastRecruiterContactAt.getTime()) / DAY_MS,
        );
        contactPenalty = Math.max(0, 0.2 * (1 - Math.min(days, 30) / 30));
        if (contactPenalty > 0.05) reasons.push("recent_contact_penalty");
      } else {
        reasons.push("not_recently_contacted");
      }
      if (verification >= 0.8) reasons.push("strong_current_verification");
      if (structured >= 0.8) reasons.push("strong_structured_match");
      if (keyword >= 0.8) reasons.push("strong_keyword_relevance");
      const score = round(
        0.42 * structured + 0.33 * keyword + 0.25 * verification - contactPenalty,
      );
      return { ...candidate, score, reasons };
    })
    .sort((a, b) => b.score - a.score || a.candidateId.localeCompare(b.candidateId));
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
