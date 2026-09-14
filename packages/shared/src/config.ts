import { z } from "zod";

const SlugSchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z][a-z0-9-]*[a-z0-9]$|^[a-z]$/);

function optionalEnv(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function requiredIdentityEnv(name: "APP_NAME" | "APP_SLUG"): string {
  const value = optionalEnv(name);
  const mode = optionalEnv("APP_MODE") || process.env.NODE_ENV || "development";
  if (!value && mode === "production") throw new Error(`${name}_required_in_production`);
  return value;
}

/**
 * Product/resource identity is configuration, never a source-code brand constant.
 * Development/test fallbacks are deliberately generic; production requires an
 * explicit APP_NAME and APP_SLUG.
 */
export function appName(): string {
  return requiredIdentityEnv("APP_NAME") || "Application";
}

export function appTagline(): string {
  const value = optionalEnv("APP_TAGLINE");
  const mode = optionalEnv("APP_MODE") || process.env.NODE_ENV || "development";
  if (!value && mode === "production") throw new Error("APP_TAGLINE_required_in_production");
  return value;
}

export function appSlug(): string {
  return SlugSchema.parse(requiredIdentityEnv("APP_SLUG") || "app");
}

export function resourcePrefix(): string {
  return SlugSchema.parse(optionalEnv("RESOURCE_PREFIX") || appSlug());
}

export function appCookiePrefix(): string {
  const explicit = optionalEnv("APP_COOKIE_PREFIX");
  return SlugSchema.parse(explicit || appSlug());
}

export function cookieName(kind: "session" | "oauth_state"): string {
  return `${appCookiePrefix()}_${kind}`;
}

export function queueName(kind: "applications" | "discovery" | "application_dead_letter"): string {
  const explicit =
    kind === "applications"
      ? optionalEnv("APPLICATION_QUEUE_NAME")
      : kind === "discovery"
        ? optionalEnv("DISCOVERY_QUEUE_NAME")
        : optionalEnv("APPLICATION_DEAD_LETTER_QUEUE_NAME");
  const suffix = kind === "application_dead_letter" ? "application-dead" : kind;
  const candidate = explicit || `${resourcePrefix()}-${suffix}`;
  return candidate
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 63);
}
