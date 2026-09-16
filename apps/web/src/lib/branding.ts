const supportedThemes = ["dracula", "cupcake", "retro", "coffee", "light", "dark"] as const;
export type SupportedTheme = (typeof supportedThemes)[number];

const rawName = process.env.NEXT_PUBLIC_APP_NAME?.trim();
const rawTagline = process.env.NEXT_PUBLIC_APP_TAGLINE?.trim();
const rawSlug = process.env.NEXT_PUBLIC_APP_SLUG?.trim();
const mode = process.env.NEXT_PUBLIC_APP_MODE?.trim() || process.env.NODE_ENV || "development";

if (mode === "production") {
  if (!rawName) throw new Error("NEXT_PUBLIC_APP_NAME_required_in_production");
  if (!rawTagline) throw new Error("NEXT_PUBLIC_APP_TAGLINE_required_in_production");
  if (!rawSlug) throw new Error("NEXT_PUBLIC_APP_SLUG_required_in_production");
}

function parseUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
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
  name: rawName || "Application",
  tagline: rawTagline || "",
  slug: rawSlug || "app",
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null,
  xUrl: parseUrl(process.env.NEXT_PUBLIC_X_URL),
  linkedinUrl: parseUrl(process.env.NEXT_PUBLIC_LINKEDIN_URL),
  defaultTheme: configuredTheme(),
  supportedThemes,
};
