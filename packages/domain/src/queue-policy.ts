import type { QueueMode } from "./commercial";
import type { ApplicationQueueItem } from "./types";

export interface QueuePolicy {
  sharedMaxPerCandidatePerCycle: number;
  sharedConcurrency: number;
  personalConcurrencyPerCandidate: number;
  maxAttempts: number;
  retryBaseSeconds: number;
}

export interface QueueCandidate {
  candidateId: string;
  queueMode: QueueMode;
  lastApplicationAt: Date | null;
}

export function prioritizeSharedCandidates(candidates: QueueCandidate[]): QueueCandidate[] {
  return [...candidates]
    .filter((candidate) => candidate.queueMode === "shared")
    .sort((a, b) => {
      if (!a.lastApplicationAt && b.lastApplicationAt) return -1;
      if (a.lastApplicationAt && !b.lastApplicationAt) return 1;
      if (!a.lastApplicationAt && !b.lastApplicationAt)
        return a.candidateId.localeCompare(b.candidateId);
      return (a.lastApplicationAt?.getTime() ?? 0) - (b.lastApplicationAt?.getTime() ?? 0);
    });
}

export function retryNotBefore(
  item: Pick<ApplicationQueueItem, "attempt">,
  baseSeconds: number,
  now = new Date(),
  jitterUnit = 0.5,
): Date {
  const exponent = Math.max(0, item.attempt - 1);
  const cappedSeconds = Math.min(baseSeconds * 2 ** exponent, 3600);
  const jitter = cappedSeconds * 0.25 * Math.max(0, Math.min(1, jitterUnit));
  return new Date(now.getTime() + (cappedSeconds + jitter) * 1000);
}

export function makeApplicationIdempotencyKey(
  candidateId: string,
  jobFingerprint: string,
  blueprintVersion: number,
): string {
  return `${candidateId}:${jobFingerprint}:v${blueprintVersion}`;
}
