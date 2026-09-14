export function encodeTextJson(value: unknown): string {
  return JSON.stringify(value);
}

export function decodeTextJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
