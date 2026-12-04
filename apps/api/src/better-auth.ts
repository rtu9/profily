import { getDatabase, IdentityRepository } from "@app/db";
import { appCookiePrefix, getEnv } from "@app/shared";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import type { Account } from "better-auth/types";
import { getAllowedOrigins } from "./security.js";

function runtimeMode(): string {
  return process.env.APP_MODE?.trim() || process.env.NODE_ENV?.trim() || "development";
}

function configuredGoogleProvider() {
  const clientId = getEnv("GOOGLE_CLIENT_ID", false);
  const clientSecret = getEnv("GOOGLE_CLIENT_SECRET", false);
  if (!clientId || !clientSecret) {
    throw new Error("google_sso_credentials_required");
  }

  return {
    clientId,
    clientSecret,
    accessType: "online" as const,
    disableDefaultScope: true,
    scope: ["openid", "email", "profile"],
    redirectURI:
      getEnv("GOOGLE_REDIRECT_URI", false) ||
      `${getEnv("BETTER_AUTH_URL", false) || getEnv("APP_ORIGIN", false) || "http://localhost:3000"}/api/auth/callback/google`,
  };
}

async function syncApplicationIdentity(account: Account): Promise<void> {
  if (account.providerId !== "google") return;

  const user = await getDatabase().user.findUnique({
    where: { id: account.userId },
  });
  if (!user) throw new Error("better_auth_user_missing");

  const identity = await new IdentityRepository().upsertBetterAuthIdentity({
    authUserId: user.id,
    googleSubject: account.accountId,
    email: user.email,
    displayName: user.name,
    avatarUrl: user.image ?? null,
  });

  // Root authority is pinned to a verified, stable Google provider subject.
  // Email is display metadata and must never grant Owner by itself.
  const ownerGoogleSubject = getEnv("OWNER_GOOGLE_SUBJECT", false).trim();
  const ownerEmail = getEnv("OWNER_GOOGLE_EMAIL", false).toLowerCase();
  if (
    ownerGoogleSubject &&
    ownerGoogleSubject === account.accountId &&
    (!ownerEmail || ownerEmail === identity.normalizedEmail)
  ) {
    const database = getDatabase();
    const ownerRole = await database.adminRole.upsert({
      where: { name: "system-owner" },
      update: { permissionsText: '["*"]', systemOwner: true },
      create: { name: "system-owner", permissionsText: '["*"]', systemOwner: true },
    });
    await database.adminMembership.upsert({
      where: { identityId_roleId: { identityId: identity.id, roleId: ownerRole.id } },
      update: {},
      create: { identityId: identity.id, roleId: ownerRole.id },
    });
  }
}

const baseURL =
  getEnv("BETTER_AUTH_URL", false) || getEnv("APP_ORIGIN", false) || "http://localhost:3000";
const trustedOrigins = Array.from(new Set([baseURL, ...getAllowedOrigins()])).filter(Boolean);
const google = configuredGoogleProvider();

export const auth = betterAuth({
  database: drizzleAdapter(getDatabase().drizzle, { provider: "pg" }),
  baseURL,
  basePath: "/api/auth",
  secret:
    getEnv("BETTER_AUTH_SECRET", false) ||
    (runtimeMode() === "production"
      ? getEnv("BETTER_AUTH_SECRET")
      : "test-secret-at-least-32-characters-long"),
  trustedOrigins,
  user: { modelName: "user" },
  session: {
    modelName: "session",
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
  },
  account: {
    modelName: "account",
    encryptOAuthTokens: true,
    storeStateStrategy: "database",
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
      allowDifferentEmails: false,
      disableImplicitLinking: false,
    },
  },
  verification: { modelName: "verification" },
  ...(google ? { socialProviders: { google } } : {}),
  advanced: {
    cookiePrefix: appCookiePrefix(),
    cookies: {
      session_token: {
        name: `${appCookiePrefix()}_session`,
      },
    },
    useSecureCookies: baseURL.startsWith("https://"),
  },
  databaseHooks: {
    account: {
      create: { after: syncApplicationIdentity },
      update: { after: syncApplicationIdentity },
    },
  },
});
