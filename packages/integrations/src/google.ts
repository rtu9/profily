import { OAuth2Client } from "google-auth-library";
import { z } from "zod";

export const GOOGLE_IDENTITY_SCOPES = ["openid", "email", "profile"] as const;

const TokenSchema = z.object({
  access_token: z.string().optional(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
  token_type: z.string().optional(),
  expiry_date: z.number().optional(),
});
const ProfileSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  verified_email: z.boolean().optional(),
  name: z.string().optional(),
  picture: z.string().url().optional(),
});

export function googleOAuthClient(config: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}) {
  return new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
}

export function googleAuthorizationUrl(
  client: OAuth2Client,
  state: string,
  additionalScopes: string[] = [],
): string {
  return client.generateAuthUrl({
    access_type: "offline",
    include_granted_scopes: true,
    prompt: "consent",
    scope: [...GOOGLE_IDENTITY_SCOPES, ...additionalScopes.filter(Boolean)],
    state,
  });
}

export async function exchangeGoogleCode(client: OAuth2Client, code: string) {
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token ?? "",
  });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) throw new Error("google_identity_incomplete");
  return {
    tokens: TokenSchema.parse(tokens),
    profile: ProfileSchema.parse({
      id: payload.sub,
      email: payload.email,
      verified_email: payload.email_verified,
      name: payload.name,
      picture: payload.picture,
    }),
  };
}

export interface MailSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
}

export class GmailBroker {
  constructor(private readonly accessToken: string) {}
  private async call(path: string, init?: RequestInit) {
    const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
    });
    if (!response.ok) throw new Error(`gmail_${response.status}`);
    return response;
  }

  async recentMessages(limit = 10, query = ""): Promise<MailSummary[]> {
    const n = Math.max(1, Math.min(limit, 25));
    const search = new URLSearchParams({ maxResults: String(n), ...(query ? { q: query } : {}) });
    const listing = z
      .object({ messages: z.array(z.object({ id: z.string(), threadId: z.string() })).optional() })
      .parse(await (await this.call(`/messages?${search}`)).json());
    const messages = await Promise.all(
      (listing.messages ?? []).map(async ({ id, threadId }) => {
        const raw = z
          .object({
            id: z.string(),
            threadId: z.string(),
            snippet: z.string().default(""),
            payload: z.object({
              headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]),
            }),
          })
          .parse(
            await (
              await this.call(
                `/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
              )
            ).json(),
          );
        const h = Object.fromEntries(
          raw.payload.headers.map((item) => [item.name.toLowerCase(), item.value]),
        );
        return {
          id,
          threadId,
          from: h.from ?? "",
          to: h.to ?? "",
          subject: h.subject ?? "",
          date: h.date ?? "",
          snippet: raw.snippet,
        };
      }),
    );
    return messages;
  }

  async sendRaw(rawRfc2822: string): Promise<{ id: string; threadId: string }> {
    const raw = Buffer.from(rawRfc2822, "utf8").toString("base64url");
    return z
      .object({ id: z.string(), threadId: z.string() })
      .parse(
        await (
          await this.call("/messages/send", { method: "POST", body: JSON.stringify({ raw }) })
        ).json(),
      );
  }
}
