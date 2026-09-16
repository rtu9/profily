const supportedThemes = ["dracula", "cupcake", "retro", "coffee", "light", "dark"] as const;
export type SupportedTheme = (typeof supportedThemes)[number];

function requiredPublicIdentity(
  name: "NEXT_PUBLIC_APP_NAME" | "NEXT_PUBLIC_APP_SLUG",
  fallback: string,
): string {
  const value = process.env[name]?.trim();
  const mode = process.env.NEXT_PUBLIC_APP_MODE?.trim() || process.env.NODE_ENV || "development";
  if (!value && mode === "production") throw new Error(`${name}_required_in_production`);
  return value || fallback;
}

function optionalUrl(name: string): string | null {
  const raw = process.env[name]?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function configuredTheme(): SupportedTheme {
  const raw = process.env.NEXT_PUBLIC_DEFAULT_THEME?.trim();
  return supportedThemes.includes(raw as SupportedTheme) ? (raw as SupportedTheme) : "dracula";
}

export const branding = {
  name: requiredPublicIdentity("NEXT_PUBLIC_APP_NAME", "Application"),
  tagline: (() => {
    const value = process.env.NEXT_PUBLIC_APP_TAGLINE?.trim() || "";
    const mode = process.env.NEXT_PUBLIC_APP_MODE?.trim() || process.env.NODE_ENV || "development";
    if (!value && mode === "production")
      throw new Error("NEXT_PUBLIC_APP_TAGLINE_required_in_production");
    return value;
  })(),
  slug: requiredPublicIdentity("NEXT_PUBLIC_APP_SLUG", "app"),
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null,
  xUrl: optionalUrl("NEXT_PUBLIC_X_URL"),
  linkedinUrl: optionalUrl("NEXT_PUBLIC_LINKEDIN_URL"),
  defaultTheme: configuredTheme(),
  supportedThemes,
};
