import { createHmac, randomUUID } from "node:crypto";
import { getDatabase } from "@app/db";
import { cookieName, getEnv } from "@app/shared";

type TestIdentity = {
  id: string;
  authUserId?: string | null;
  googleSubject: string;
  normalizedEmail: string;
  displayEmail: string;
  displayName?: string | null;
  avatarUrl?: string | null;
};

type SessionInput = TestIdentity | { identityId: string; persona?: string | null };

function assertTestMode(): void {
  if (process.env.APP_MODE !== "test") throw new Error("test_auth_fixture_requires_test_mode");
  if (!getEnv("BETTER_AUTH_SECRET", false)) throw new Error("BETTER_AUTH_SECRET_required");
}

async function resolveIdentity(input: SessionInput): Promise<TestIdentity> {
  if ("identityId" in input) {
    return (await getDatabase().identity.findUniqueOrThrow({
      where: { id: input.identityId },
    })) as TestIdentity;
  }
  return input;
}

export async function createTestSessionCookie(input: SessionInput): Promise<string> {
  assertTestMode();
  const identity = await resolveIdentity(input);
  const database = getDatabase();
  const now = new Date();
  const userId = identity.authUserId || `test-auth-user-${randomUUID()}`;
  const sessionToken = `test-auth-session-${randomUUID()}`;
  await database.raw
    .insertInto("AuthUser" as never)
    .values({
      id: userId,
      createdAt: now,
      updatedAt: now,
      email: identity.normalizedEmail,
      emailVerified: true,
      name: identity.displayName || identity.displayEmail,
      image: identity.avatarUrl ?? null,
    } as never)
    .execute();
  await database.raw
    .insertInto("AuthAccount" as never)
    .values({
      id: `test-auth-account-${randomUUID()}`,
      createdAt: now,
      updatedAt: now,
      providerId: "google",
      accountId: identity.googleSubject,
      userId,
      accessToken: null,
      refreshToken: null,
      idToken: null,
      accessTokenExpiresAt: null,
      refreshTokenExpiresAt: null,
      scope: null,
      password: null,
    } as never)
    .execute();
  await database.raw
    .insertInto("AuthSession" as never)
    .values({
      id: `test-auth-session-row-${randomUUID()}`,
      createdAt: now,
      updatedAt: now,
      userId,
      expiresAt: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
      token: sessionToken,
      ipAddress: "127.0.0.1",
      userAgent: "test-fixture",
    } as never)
    .execute();
  await database.identity.update({ where: { id: identity.id }, data: { authUserId: userId } });

  const signature = createHmac("sha256", getEnv("BETTER_AUTH_SECRET"))
    .update(sessionToken)
    .digest("base64");
  return `${sessionToken}.${signature}`;
}

export function testSessionCookie(token: string): string {
  const secure = getEnv("APP_ORIGIN", false).startsWith("https://") ? "; Secure" : "";
  return `${cookieName("session")}=${token}; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=1209600`;
}
