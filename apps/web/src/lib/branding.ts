function requiredPublicIdentity(
  name: "NEXT_PUBLIC_APP_NAME" | "NEXT_PUBLIC_APP_SLUG",
  fallback: string,
): string {
  const value = process.env[name]?.trim();
  const mode = process.env.NEXT_PUBLIC_APP_MODE?.trim() || process.env.NODE_ENV || "development";
  if (!value && mode === "production") throw new Error(`${name}_required_in_production`);
  return value || fallback;
}

export const branding = {
  name: requiredPublicIdentity("NEXT_PUBLIC_APP_NAME", "Application"),
  tagline:
    process.env.NEXT_PUBLIC_APP_TAGLINE?.trim() ||
    "Structured hiring without repetitive applications.",
  slug: requiredPublicIdentity("NEXT_PUBLIC_APP_SLUG", "app"),
};
