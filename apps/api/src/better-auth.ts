import { getDatabase, IdentityRepository } from "@app/db";
import { appCookiePrefix, getEnv } from "@app/shared";
import { kyselyAdapter } from "@better-auth/kysely-adapter";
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
    if (runtimeMode() === "production") throw new Error("google_sso_credentials_required");
    return undefined;
  }

  return {
    clientId,
    clientSecret,
    accessType: "offline" as const,
    scope: ["openid", "email", "profile"],
    redirectURI:
      getEnv("GOOGLE_REDIRECT_URI", false) ||
      `${getEnv("BETTER_AUTH_URL", false) || getEnv("APP_ORIGIN")}/api/auth/callback/google`,
  };
}

async function syncApplicationIdentity(account: Account): Promise<void> {
  if (account.providerId !== "google") return;

  const user = (await getDatabase()
    .raw.selectFrom("AuthUser" as never)
    .selectAll()
    .where("id" as never, "=", account.userId as never)
    .executeTakeFirst()) as
    | { id: string; email: string; name: string; image?: string | null }
    | undefined;
  if (!user) throw new Error("better_auth_user_missing");

  const identity = await new IdentityRepository().upsertBetterAuthIdentity({
    authUserId: user.id,
    googleSubject: account.accountId,
    email: user.email,
    displayName: user.name,
    avatarUrl: user.image ?? null,
  });

  const ownerEmail = getEnv("OWNER_GOOGLE_EMAIL", false).toLowerCase();
  if (ownerEmail && ownerEmail === identity.normalizedEmail) {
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

const baseURL = getEnv("BETTER_AUTH_URL", false) || getEnv("APP_ORIGIN");
const trustedOrigins = Array.from(new Set([baseURL, ...getAllowedOrigins()])).filter(Boolean);
const google = configuredGoogleProvider();

export const auth = betterAuth({
  database: kyselyAdapter(getDatabase().raw, { type: "mssql", transaction: true }),
  baseURL,
  basePath: "/api/auth",
  secret: getEnv("BETTER_AUTH_SECRET"),
  trustedOrigins,
  user: { modelName: "AuthUser" },
  session: {
    modelName: "AuthSession",
    expiresIn: 60 * 60 * 24 * 14,
    updateAge: 60 * 60 * 24,
  },
  account: {
    modelName: "AuthAccount",
    encryptOAuthTokens: true,
    storeStateStrategy: "database",
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
      allowDifferentEmails: false,
      disableImplicitLinking: false,
    },
  },
  verification: { modelName: "AuthVerification" },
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
