export function retryDelaySeconds(
  attempt: number,
  baseSeconds: number,
  maxSeconds: number,
): number {
  if (!Number.isInteger(attempt) || attempt < 1) throw new Error("invalid_retry_attempt");
  if (!Number.isInteger(baseSeconds) || baseSeconds < 1) throw new Error("invalid_retry_base");
  if (!Number.isInteger(maxSeconds) || maxSeconds < baseSeconds)
    throw new Error("invalid_retry_max");
  const multiplier = 2 ** Math.min(attempt - 1, 20);
  return Math.min(baseSeconds * multiplier, maxSeconds);
}
