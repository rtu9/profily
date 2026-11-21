import { decryptSecret } from "./crypto.js";

export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const FORBIDDEN_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.metadata",
  "https://mail.google.com/",
] as const;

export function buildGmailAuthorizeUrl(config: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge?: string;
}): string {
  if (!config.clientId?.trim()) throw new Error("GOOGLE_CLIENT_ID_required");
  if (!config.redirectUri?.trim()) throw new Error("GOOGLE_REDIRECT_URI_required");
  if (!config.state?.trim()) throw new Error("oauth_state_required");

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", `${GMAIL_SEND_SCOPE} openid email profile`);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", config.state);
  if (config.codeChallenge !== undefined) {
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(config.codeChallenge)) {
      throw new Error("invalid_gmail_pkce_challenge");
    }
    url.searchParams.set("code_challenge", config.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  return url.toString();
}

export function validateGmailScopes(scopeString: string): string[] {
  const granted = scopeString
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const forbidden of FORBIDDEN_SCOPES) {
    if (granted.includes(forbidden)) {
      throw new Error(`forbidden_mailbox_scope_rejected: ${forbidden}`);
    }
  }

  if (!granted.includes(GMAIL_SEND_SCOPE)) {
    throw new Error("missing_required_gmail_send_scope");
  }

  return granted;
}

export async function exchangeGmailCode(config: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier?: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  refreshToken: string;
  scopes: string[];
  googleSubject: string;
  email: string;
}> {
  const fetchFn = config.fetchImpl ?? fetch;
  const requestBody = new URLSearchParams({
    code: config.code,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });
  if (config.codeVerifier !== undefined) {
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(config.codeVerifier)) {
      throw new Error("invalid_gmail_pkce_verifier");
    }
    requestBody.set("code_verifier", config.codeVerifier);
  }
  const tokenResponse = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: requestBody,
  });

  if (!tokenResponse.ok) {
    const errorBody = await tokenResponse.text().catch(() => "");
    throw new Error(
      `google_oauth_token_exchange_failed: HTTP ${tokenResponse.status} ${errorBody}`,
    );
  }

  const tokenData = (await tokenResponse.json()) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
  };

  if (!tokenData.refresh_token) {
    throw new Error("gmail_refresh_token_missing_consent_required");
  }

  const grantedScopes = validateGmailScopes(tokenData.scope ?? "");

  // Retrieve user identity (stable sub and email) via userinfo
  let googleSubject = "";
  let email = "";

  if (tokenData.access_token) {
    const userinfoRes = await fetchFn("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (userinfoRes.ok) {
      const userinfo = (await userinfoRes.json()) as { sub?: string; email?: string };
      googleSubject = userinfo.sub ?? "";
      email = userinfo.email ?? "";
    }
  }

  // Do not decode an id_token as an identity fallback: its claims are not
  // verified here (signature, issuer, audience, expiry). A successful
  // authenticated Google userinfo call is required for this Gmail grant.
  if (!googleSubject) throw new Error("google_provider_subject_missing");
  if (!email) throw new Error("google_provider_email_missing");

  return {
    refreshToken: tokenData.refresh_token,
    scopes: grantedScopes,
    googleSubject,
    email,
  };
}

export async function refreshGmailAccessToken(config: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<{ accessToken: string; expiresIn: number }> {
  const fetchFn = config.fetchImpl ?? fetch;
  const response = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`gmail_token_refresh_failed: HTTP ${response.status} ${errText}`);
  }

  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("gmail_access_token_missing_in_refresh_response");

  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in ?? 3600,
  };
}

export async function revokeGmailToken(config: {
  token: string;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const fetchFn = config.fetchImpl ?? fetch;
  try {
    await fetchFn(
      `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(config.token)}`,
      { method: "POST" },
    );
  } catch {
    // Best-effort revocation with upstream provider
  }
}

export function formatRfc2822Message(input: {
  from?: string;
  to: string;
  subject: string;
  textBody: string;
  inReplyTo?: string;
  references?: string;
}): string {
  for (const value of [input.from, input.to, input.subject, input.inReplyTo, input.references]) {
    if (
      value &&
      [...value].some(
        (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
      )
    )
      throw new Error("invalid_mail_header");
  }
  const lines: string[] = [];
  if (input.from?.trim()) lines.push(`From: ${input.from.trim()}`);
  lines.push(`To: ${input.to.trim()}`);
  lines.push(`Subject: ${input.subject.trim()}`);
  lines.push("MIME-Version: 1.0");
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push("Content-Transfer-Encoding: 7bit");
  if (input.inReplyTo?.trim()) lines.push(`In-Reply-To: ${input.inReplyTo.trim()}`);
  if (input.references?.trim()) lines.push(`References: ${input.references.trim()}`);
  lines.push("");
  lines.push(input.textBody);
  return lines.join("\r\n");
}

export async function sendGmailMessage(config: {
  accessToken: string;
  rawMessage: string;
  threadId?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ messageId: string; threadId?: string }> {
  const fetchFn = config.fetchImpl ?? fetch;
  const rawBase64Url = Buffer.from(config.rawMessage, "utf8").toString("base64url");

  const response = await fetchFn("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      raw: rawBase64Url,
      ...(config.threadId ? { threadId: config.threadId } : {}),
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new Error(`gmail_api_send_failed: HTTP ${response.status} ${errorBody}`);
  }

  const result = (await response.json()) as { id?: string; threadId?: string };
  if (!result.id) throw new Error("gmail_api_send_missing_message_id");

  return {
    messageId: result.id,
    ...(result.threadId ? { threadId: result.threadId } : {}),
  };
}

export interface GmailSendPort {
  send(config: {
    accessToken: string;
    rawMessage: string;
    threadId?: string;
  }): Promise<{ messageId: string; threadId?: string }>;
}

export class ProductionGmailSendAdapter implements GmailSendPort {
  async send(config: {
    accessToken: string;
    rawMessage: string;
    threadId?: string;
  }): Promise<{ messageId: string; threadId?: string }> {
    return sendGmailMessage(config);
  }
}

export type FakeGmailOutcome =
  | { type: "success"; messageId?: string }
  | { type: "reject"; error: string }
  | { type: "timeout_uncertain" };

export class DeterministicFakeGmailAdapter implements GmailSendPort {
  constructor(private outcome: FakeGmailOutcome = { type: "success" }) {}

  setOutcome(outcome: FakeGmailOutcome) {
    this.outcome = outcome;
  }

  async send(_config: {
    accessToken: string;
    rawMessage: string;
    threadId?: string;
  }): Promise<{ messageId: string; threadId?: string }> {
    if (this.outcome.type === "reject") {
      throw new Error(this.outcome.error);
    }
    if (this.outcome.type === "timeout_uncertain") {
      const err = new Error("Gateway Timeout: ETIMEDOUT contacting Gmail API");
      (err as any).name = "TimeoutError";
      (err as any).isTimeout = true;
      throw err;
    }
    const suffix = Math.random().toString(36).slice(2, 10);
    return {
      messageId: this.outcome.messageId || `msg_fake_${suffix}`,
    };
  }
}
