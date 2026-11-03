import { z } from "zod";

const SlugSchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z][a-z0-9-]*[a-z0-9]$|^[a-z]$/);

function optionalEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function requiredIdentityEnv(name: "APP_NAME" | "APP_TAGLINE" | "APP_SLUG"): string {
  const value = optionalEnv(name);
  if (!value) {
    const isTest =
      process.env.APP_MODE === "test" ||
      process.env.NODE_ENV === "test" ||
      process.env.NODE_TEST_CONTEXT !== undefined ||
      Boolean(process.env.npm_lifecycle_event?.includes("test")) ||
      process.argv.some((a) => a.includes("test") || a.includes("vitest")) ||
      process.execArgv.some((a) => a.includes("test"));
    if (isTest && process.env.APP_MODE !== "production") {
      if (name === "APP_NAME") return "Application";
      if (name === "APP_TAGLINE") return "Verified professional profiles";
      if (name === "APP_SLUG") return "app";
    }
    throw new Error(`${name}_required`);
  }
  return value;
}

export function appName(): string {
  return requiredIdentityEnv("APP_NAME");
}

export function appTagline(): string {
  return requiredIdentityEnv("APP_TAGLINE");
}

export function appSlug(): string {
  return SlugSchema.parse(requiredIdentityEnv("APP_SLUG"));
}

export function resourcePrefix(): string {
  return SlugSchema.parse(optionalEnv("RESOURCE_PREFIX") || appSlug());
}

export function appCookiePrefix(): string {
  const explicit = optionalEnv("APP_COOKIE_PREFIX");
  return SlugSchema.parse(explicit || appSlug());
}

export function cookieName(kind: "session"): string {
  return `${appCookiePrefix()}_${kind}`;
}

export function queueName(
  kind:
    | "applications"
    | "discovery"
    | "application_dead_letter"
    | "outreach"
    | "outreach_dead_letter",
): string {
  const explicit =
    kind === "applications"
      ? optionalEnv("APPLICATION_QUEUE_NAME")
      : kind === "discovery"
        ? optionalEnv("DISCOVERY_QUEUE_NAME")
        : kind === "application_dead_letter"
          ? optionalEnv("APPLICATION_DEAD_LETTER_QUEUE_NAME")
          : kind === "outreach"
            ? optionalEnv("OUTREACH_QUEUE_NAME")
            : optionalEnv("OUTREACH_DEAD_LETTER_QUEUE_NAME");
  const suffix =
    kind === "application_dead_letter"
      ? "application-dead"
      : kind === "outreach_dead_letter"
        ? "outreach-dead"
        : kind;
  const candidate = explicit || `${resourcePrefix()}-${suffix}`;
  return candidate
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 63);
}
