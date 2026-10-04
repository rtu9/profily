const supportedThemes = ["dracula", "cupcake", "retro", "coffee", "light", "dark"] as const;
export type SupportedTheme = (typeof supportedThemes)[number];

function requiredPublicEnv(
  name:
    | "NEXT_PUBLIC_APP_NAME"
    | "NEXT_PUBLIC_APP_TAGLINE"
    | "NEXT_PUBLIC_APP_SLUG"
    | "NEXT_PUBLIC_DEFAULT_THEME",
): string {
  const values: Record<string, string | undefined> = {
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_APP_TAGLINE: process.env.NEXT_PUBLIC_APP_TAGLINE,
    NEXT_PUBLIC_APP_SLUG: process.env.NEXT_PUBLIC_APP_SLUG,
    NEXT_PUBLIC_DEFAULT_THEME: process.env.NEXT_PUBLIC_DEFAULT_THEME,
  };
  const value = values[name]?.trim();
  if (!value) throw new Error(`${name}_required`);
  return value;
}

const rawName = requiredPublicEnv("NEXT_PUBLIC_APP_NAME");
const rawTagline = requiredPublicEnv("NEXT_PUBLIC_APP_TAGLINE");
const rawSlug = requiredPublicEnv("NEXT_PUBLIC_APP_SLUG");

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
  const raw = requiredPublicEnv("NEXT_PUBLIC_DEFAULT_THEME");
  if (!supportedThemes.includes(raw as SupportedTheme)) {
    throw new Error("NEXT_PUBLIC_DEFAULT_THEME_invalid");
  }
  return raw as SupportedTheme;
}

export const branding = {
  name: rawName,
  tagline: rawTagline,
  slug: rawSlug,
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || null,
  xUrl: parseUrl(process.env.NEXT_PUBLIC_X_URL),
  linkedinUrl: parseUrl(process.env.NEXT_PUBLIC_LINKEDIN_URL),
  defaultTheme: configuredTheme(),
  supportedThemes,
};
