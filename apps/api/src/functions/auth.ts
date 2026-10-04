import { getDatabase, IdentityRepository } from "@app/db";
import { PersonaSchema } from "@app/domain";
import type { HttpResponseInit } from "@azure/functions";
import { z } from "zod";
import { auth } from "../better-auth.js";
import { app, type HttpRequest } from "../floci-app.js";
import { parseBody, success, toError } from "../http.js";

function headerRecord(request: HttpRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  return headers;
}

function responseHeaders(response: Response): Record<string, string | string[]> {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") headers[key] = value;
  });
  const getSetCookie = (response.headers as Headers & { getSetCookie?: () => string[] })
    .getSetCookie;
  const cookies = getSetCookie?.call(response.headers) ?? [];
  if (cookies.length) headers["set-cookie"] = cookies;
  return headers;
}

export async function betterAuthHandler(request: HttpRequest): Promise<HttpResponseInit> {
  const route = request.params.authRoute ?? "";
  const source = new URL(request.url || "http://functions.invalid");
  source.pathname = `/api/auth/${route}`.replace(/\/+/g, "/");
  const method = request.method.toUpperCase();
  const body =
    method === "GET" || method === "HEAD" || method === "OPTIONS"
      ? undefined
      : await request.text();
  const webRequest = new Request(source, {
    method,
    headers: headerRecord(request),
    ...(body ? { body } : {}),
  });
  const response = await auth.handler(webRequest);
  return {
    status: response.status,
    headers: responseHeaders(response),
    body: await response.text(),
  };
}

export async function personaSelectionHandler(request: HttpRequest): Promise<HttpResponseInit> {
  try {
    const session = await auth.api.getSession({ headers: headerRecord(request) });
    if (!session?.user?.id) throw new Error("unauthorized");
    const body = await parseBody(request, z.object({ persona: PersonaSchema }));
    const identities = new IdentityRepository();
    const existing = await identities.findByAuthUserId(session.user.id);
    if (!existing) throw new Error("unauthorized");
    const identity = await identities.setPersona(existing.id, body.persona);
    let destination = body.persona === "candidate" ? "/candidate" : "/recruiter";
    if (body.persona === "verifier") {
      const verifierProfile = await getDatabase().verifierProfile.findUnique({
        where: { identityId: identity.id },
        select: { id: true },
      });
      destination = verifierProfile ? "/verification" : "/onboarding?complete=verifier";
    }
    return success({ persona: identity.persona, destination });
  } catch (error) {
    return toError(error);
  }
}

app.http("auth-persona", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/persona",
  handler: personaSelectionHandler,
});

app.http("better-auth", {
  methods: ["GET", "POST", "OPTIONS"],
  authLevel: "anonymous",
  route: "auth/{*authRoute}",
  handler: betterAuthHandler,
});
