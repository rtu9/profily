import type { EmploymentInterval } from "./types";

const DAY_MS = 86_400_000;

export function calculateNonOverlappingExperienceYears(
  intervals: EmploymentInterval[],
  now = new Date(),
): number {
  const ranges = intervals
    .map(({ startDate, endDate }) => ({
      start: new Date(startDate).getTime(),
      end: (endDate ? new Date(endDate) : now).getTime(),
    }))
    .filter(
      (range) =>
        Number.isFinite(range.start) && Number.isFinite(range.end) && range.end > range.start,
    )
    .sort((a, b) => a.start - b.start);

  if (ranges.length === 0) return 0;

  let totalMs = 0;
  let currentStart = ranges[0]?.start ?? 0;
  let currentEnd = ranges[0]?.end ?? 0;

  for (const range of ranges.slice(1)) {
    if (range.start <= currentEnd) {
      currentEnd = Math.max(currentEnd, range.end);
    } else {
      totalMs += currentEnd - currentStart;
      currentStart = range.start;
      currentEnd = range.end;
    }
  }
  totalMs += currentEnd - currentStart;

  return Math.round((totalMs / DAY_MS / 365.2425) * 100) / 100;
}
