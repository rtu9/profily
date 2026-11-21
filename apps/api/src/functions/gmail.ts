import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getDatabase } from "@app/db";
import {
  buildGmailAuthorizeUrl,
  decryptSecret,
  encryptSecret,
  exchangeGmailCode,
  revokeGmailToken,
} from "@app/integrations";
import { getEnv } from "@app/shared";
import { z } from "zod";
import { requireSession } from "../auth.js";
import { app, type HttpRequest } from "../floci-app.js";
import { parseBody, success, toError } from "../http.js";

const CallbackPayload = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

function stateSecret(): string {
  return getEnv("DATA_ENCRYPTION_KEY", false) || getEnv("BETTER_AUTH_SECRET");
}

/**
 * The signed OAuth state carries a fresh nonce. Derive the PKCE verifier
 * server-side using a keyed domain-separated HMAC. The browser only sees the
 * public SHA-256 challenge and cannot exchange a stolen authorization code.
 * Keep the secret in protected Functions configuration.
 */
export function gmailPkceVerifier(signedState: string): string {
  verifyOAuthState(signedState);
  return createHmac("sha256", stateSecret())
    .update("gmail-consent-pkce:" + signedState)
    .digest("base64url");
}

export function signOAuthState(identityId: string): string {
  const nonce = randomBytes(16).toString("hex");
  const timestamp = Date.now();
  const payload = Buffer.from(JSON.stringify({ identityId, nonce, timestamp })).toString(
    "base64url",
  );
  const signature = createHmac("sha256", stateSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyOAuthState(
  stateString: string,
  maxAgeMs = 15 * 60 * 1000,
): { identityId: string } {
  const [payload, signature] = stateString.split(".");
  if (!payload || !signature) throw new Error("invalid_oauth_state");

  const expectedSignature = createHmac("sha256", stateSecret()).update(payload).digest("base64url");
  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);
  if (sigBuffer.length !== expectedBuffer.length || !timingSafeEqual(sigBuffer, expectedBuffer)) {
    throw new Error("invalid_oauth_state");
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      identityId?: string;
      nonce?: string;
      timestamp?: number;
    };
    if (typeof data.identityId !== "string" || data.identityId.length < 1 ||
        typeof data.nonce !== "string" || !/^[0-9a-f]{32}$/.test(data.nonce) ||
        !Number.isSafeInteger(data.timestamp)) {
      throw new Error("invalid_oauth_state");
    }
    if (data.timestamp! > Date.now() + 60_000) throw new Error("invalid_oauth_state");
    if (Date.now() - data.timestamp! > maxAgeMs) throw new Error("oauth_state_expired");
    return { identityId: data.identityId };
  } catch (err) {
    if (err instanceof Error && err.message === "oauth_state_expired") throw err;
    throw new Error("invalid_oauth_state");
  }
}

/**
 * The static Next.js onboarding page receives the Google GET redirect and
 * performs the authenticated JSON POST to the Functions token endpoint.
 * Google must NEVER redirect directly into that POST-only endpoint.
 */
export function gmailRedirectUri(appOrigin: string, explicit?: string): string {
  const origin = new URL(appOrigin);
  const target = new URL(explicit?.trim() || "/onboarding", origin);
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
  if (
    !["http:", "https:"].includes(target.protocol) ||
    (target.protocol === "http:" && !localHost) ||
    target.origin !== origin.origin ||
    target.pathname !== "/onboarding" ||
    target.search || target.hash || target.username || target.password
  ) throw new Error("invalid_gmail_redirect_uri");
  return target.toString();
}

function googleOAuthSettings() {
  const clientId = getEnv("GOOGLE_CLIENT_ID");
  const clientSecret = getEnv("GOOGLE_CLIENT_SECRET");
  const redirectUri = gmailRedirectUri(
    getEnv("APP_ORIGIN", false) || "http://127.0.0.1:3000",
    getEnv("GOOGLE_GMAIL_REDIRECT_URI", false),
  );
  return { clientId, clientSecret, redirectUri };
}

// 1. GET /api/me/gmail - View connection status (tokens redacted)
export async function gmailStatusHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const connection = await getDatabase().gmailConnection.findFirst({
      where: { identityId: session.identityId },
    });

    if (!connection || connection.status !== "connected") {
      return success({
        connected: false,
        email: connection?.email ?? null,
        scopes: [],
        lastConnectedAt: connection?.lastConnectedAt ?? null,
        status: connection?.status ?? "disconnected",
      });
    }

    return success({
      connected: true,
      email: connection.email,
      scopes: connection.scopes.split(/[\s,]+/).filter(Boolean),
      lastConnectedAt: connection.lastConnectedAt,
      status: connection.status,
    });
  } catch (err) {
    return toError(err);
  }
}

app.http("gmailStatus", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "me/gmail",
  handler: gmailStatusHandler,
});

// 2. GET /api/auth/gmail/connect - Build authorization URL for gmail.send
export async function gmailConnectHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const { clientId, redirectUri } = googleOAuthSettings();
    const state = signOAuthState(session.identityId);
    const verifier = gmailPkceVerifier(state);
    const codeChallenge = createHash("sha256").update(verifier).digest("base64url");

    const authorizationUrl = buildGmailAuthorizeUrl({
      clientId,
      redirectUri,
      state,
      codeChallenge,
    });

    return success({ authorizationUrl });
  } catch (err) {
    return toError(err);
  }
}

app.http("gmailConnect", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "auth/gmail/connect",
  handler: gmailConnectHandler,
});

// 3. POST /api/auth/gmail/callback - Exchange code and encrypt tenant-bound refresh token
export async function gmailCallbackHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const body = await parseBody(request, CallbackPayload);
    const stateData = verifyOAuthState(body.state);

    if (stateData.identityId !== session.identityId) {
      throw new Error("oauth_state_identity_mismatch");
    }

    const { clientId, clientSecret, redirectUri } = googleOAuthSettings();
    const exchanged = await exchangeGmailCode({
      code: body.code,
      clientId,
      clientSecret,
      redirectUri,
      codeVerifier: gmailPkceVerifier(body.state),
    });

    const encryptionKey = getEnv("DATA_ENCRYPTION_KEY");
    const encryptedRefreshToken = encryptSecret(
      exchanged.refreshToken,
      encryptionKey,
      session.identityId,
    );

    const database = getDatabase();
    const existing = await database.gmailConnection.findFirst({
      where: { identityId: session.identityId },
    });

    const savedConnection = existing
      ? await database.gmailConnection.update({
          where: { id: existing.id },
          data: {
            email: exchanged.email,
            googleSubject: exchanged.googleSubject,
            encryptedRefreshToken,
            scopes: exchanged.scopes.join(" "),
            status: "connected",
            lastConnectedAt: new Date(),
          },
        })
      : await database.gmailConnection.create({
          data: {
            identityId: session.identityId,
            email: exchanged.email,
            googleSubject: exchanged.googleSubject,
            encryptedRefreshToken,
            scopes: exchanged.scopes.join(" "),
            status: "connected",
            lastConnectedAt: new Date(),
          },
        });

    return success({
      ok: true,
      email: savedConnection.email,
      status: savedConnection.status,
    });
  } catch (err) {
    return toError(err);
  }
}

app.http("gmailCallback", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/gmail/callback",
  handler: gmailCallbackHandler,
});

// 4. POST /api/auth/gmail/disconnect - Revoke token and mark disconnected
export async function gmailDisconnectHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const database = getDatabase();
    const connection = await database.gmailConnection.findFirst({
      where: { identityId: session.identityId },
    });

    if (!connection) {
      return success({ ok: true, status: "disconnected" });
    }

    if (connection.encryptedRefreshToken) {
      try {
        const encryptionKey = getEnv("DATA_ENCRYPTION_KEY");
        const rawToken = decryptSecret(
          connection.encryptedRefreshToken,
          encryptionKey,
          session.identityId,
        );
        await revokeGmailToken({ token: rawToken });
      } catch {
        // Continue with database disconnect
      }
    }

    await database.gmailConnection.update({
      where: { id: connection.id },
      data: {
        status: "disconnected",
        encryptedRefreshToken: "",
      },
    });

    return success({ ok: true, status: "disconnected" });
  } catch (err) {
    return toError(err);
  }
}

app.http("gmailDisconnect", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/gmail/disconnect",
  handler: gmailDisconnectHandler,
});
