import { randomUUID } from "node:crypto";
import { getPrisma, IdentityRepository } from "@app/db";
import {
  encryptSecret,
  exchangeGoogleCode,
  googleAuthorizationUrl,
  googleOAuthClient,
} from "@app/integrations";
import { cookieName, getEnv } from "@app/shared";
import { app } from "@azure/functions";
import { z } from "zod";
import { clearSessionCookie, sessionCookie, signSession } from "../auth";
import { json, success, toError } from "../http";

function googleClient() {
  return googleOAuthClient({
    clientId: getEnv("GOOGLE_CLIENT_ID"),
    clientSecret: getEnv("GOOGLE_CLIENT_SECRET"),
    redirectUri: `${getEnv("APP_ORIGIN")}/api/auth/google/callback`,
  });
}
app.http("google-start", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "auth/google/start",
  handler: async () => {
    const state = randomUUID();
    const url = googleAuthorizationUrl(googleClient(), state);
    return {
      status: 302,
      headers: {
        location: url,
        "set-cookie": `${cookieName("oauth_state")}=${state}; Path=/; HttpOnly${getEnv("APP_ORIGIN").startsWith("https://") ? "; Secure" : ""}; SameSite=Lax; Max-Age=600`,
      },
    };
  },
});
app.http("google-callback", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "auth/google/callback",
  handler: async (request) => {
    try {
      const code = z.string().min(1).parse(request.query.get("code"));
      const state = z.string().min(1).parse(request.query.get("state"));
      const cookieState = (request.headers.get("cookie") ?? "")
        .split(";")
        .map((x) => x.trim())
        .find((x) => x.startsWith(`${cookieName("oauth_state")}=`))
        ?.split("=")[1];
      if (!cookieState || cookieState !== state)
        return json(400, {
          ok: false,
          error: { code: "oauth_state", message: "Invalid OAuth state" },
        });
      const result = await exchangeGoogleCode(googleClient(), code);
      const identities = new IdentityRepository();
      const identity = await identities.upsertGoogleIdentity({
        googleSubject: result.profile.id,
        email: result.profile.email,
        displayName: result.profile.name,
        avatarUrl: result.profile.picture,
      });
      const ownerEmail = process.env.OWNER_GOOGLE_EMAIL?.trim().toLowerCase();
      if (ownerEmail && ownerEmail === identity.normalizedEmail) {
        const prisma = getPrisma();
        const ownerRole = await prisma.adminRole.upsert({
          where: { name: "system-owner" },
          update: { permissionsText: '["*"]', systemOwner: true },
          create: { name: "system-owner", permissionsText: '["*"]', systemOwner: true },
        });
        await prisma.adminMembership.upsert({
          where: { identityId_roleId: { identityId: identity.id, roleId: ownerRole.id } },
          update: {},
          create: { identityId: identity.id, roleId: ownerRole.id },
        });
      }
      if (result.tokens.refresh_token) {
        await getPrisma().oAuthCredential.upsert({
          where: { identityId_provider: { identityId: identity.id, provider: "google" } },
          update: {
            encryptedRefreshToken: encryptSecret(
              result.tokens.refresh_token,
              getEnv("DATA_ENCRYPTION_KEY"),
            ),
            grantedScopes: result.tokens.scope ?? "",
          },
          create: {
            identityId: identity.id,
            provider: "google",
            encryptedRefreshToken: encryptSecret(
              result.tokens.refresh_token,
              getEnv("DATA_ENCRYPTION_KEY"),
            ),
            grantedScopes: result.tokens.scope ?? "",
          },
        });
      }
      const session = await signSession({ identityId: identity.id, persona: identity.persona });
      return {
        status: 302,
        headers: {
          location: `${getEnv("APP_ORIGIN")}/onboarding`,
          "set-cookie": sessionCookie(session),
        },
      };
    } catch (error) {
      return toError(error);
    }
  },
});
app.http("logout", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/logout",
  handler: async () => ({ status: 204, headers: { "set-cookie": clearSessionCookie() } }),
});
