export function getAllowedOrigins(): string[] {
  const envOrigins = process.env.CORS_ALLOWED_ORIGINS;
  if (!envOrigins) return [];

  try {
    const parsed = JSON.parse(envOrigins) as unknown;
    if (Array.isArray(parsed)) {
      return parsed
        .filter((origin): origin is string => typeof origin === "string")
        .map((origin) => origin.trim())
        .filter(Boolean);
    }
  } catch {
    // The comma-delimited form remains supported for local application tests.
  }

  return envOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return false;
  if (getAllowedOrigins().includes(origin)) return true;

  const mode = process.env.APP_MODE || process.env.NODE_ENV || "development";
  if (mode !== "production") {
    try {
      const parsed = new URL(origin);
      return (
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") &&
        (parsed.protocol === "http:" || parsed.protocol === "https:")
      );
    } catch {
      return false;
    }
  }
  return false;
}

export function getCorsHeaders(
  origin: string | undefined,
  extraHeaders: Record<string, string | string[]> = {},
): Record<string, string | string[]> {
  const headers: Record<string, string | string[]> = { Vary: "Origin", ...extraHeaders };
  if (origin && isOriginAllowed(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
}
