export interface CircuitState {
  failures: number;
  openedAt: Date | null;
}

export interface CircuitPolicy {
  threshold: number;
  cooldownMs: number;
}

export function recordCircuitFailure(
  state: CircuitState,
  policy: CircuitPolicy,
  now = new Date(),
): CircuitState {
  const failures = state.failures + 1;
  return {
    failures,
    openedAt: failures >= policy.threshold ? (state.openedAt ?? now) : null,
  };
}

export function recordCircuitSuccess(): CircuitState {
  return { failures: 0, openedAt: null };
}

export function isCircuitOpen(
  state: CircuitState,
  policy: CircuitPolicy,
  now = new Date(),
): boolean {
  if (!state.openedAt) return false;
  return now.getTime() - state.openedAt.getTime() < policy.cooldownMs;
}
