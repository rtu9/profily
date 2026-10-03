import { getDatabase } from "@app/db";
import { cookieName, getEnv } from "@app/shared";
import type { HttpRequest } from "@azure/functions";
import { jwtVerify, SignJWT } from "jose";

const encoder = new TextEncoder();
function jwtKey() {
  return encoder.encode(getEnv("SESSION_SECRET"));
}
export async function signSession(payload: {
  identityId: string;
  persona?: string | null;
}): Promise<string> {
  return new SignJWT({ persona: payload.persona ?? null })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.identityId)
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(jwtKey());
}
export async function requireSession(
  request: HttpRequest,
): Promise<{ identityId: string; persona: string | null }> {
  const cookie = request.headers.get("cookie") ?? "";
  const name = cookieName("session");
  const token = cookie
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(`${name}=`))
    ?.split("=")[1];
  if (!token) throw new Error("unauthorized");
  try {
    const { payload } = await jwtVerify(token, jwtKey());
    if (!payload.sub) throw new Error("unauthorized");
    return {
      identityId: payload.sub,
      persona: typeof payload.persona === "string" ? payload.persona : null,
    };
  } catch {
    throw new Error("unauthorized");
  }
}
function secureCookieFlag(): string {
  return getEnv("APP_ORIGIN").startsWith("https://") ? "; Secure" : "";
}
export function sessionCookie(token: string): string {
  return `${cookieName("session")}=${token}; Path=/; HttpOnly${secureCookieFlag()}; SameSite=Lax; Max-Age=1209600`;
}
export function clearSessionCookie(): string {
  return `${cookieName("session")}=; Path=/; HttpOnly${secureCookieFlag()}; SameSite=Lax; Max-Age=0`;
}

function parsePermissions(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export async function requireAdminPermission(
  request: HttpRequest,
  permission: string,
): Promise<{ identityId: string; systemOwner: boolean }> {
  const session = await requireSession(request);
  const memberships = await getDatabase().adminMembership.findMany({
    where: { identityId: session.identityId },
    include: { role: true },
  });
  if (!memberships.length) throw new Error("forbidden");
  const systemOwner = memberships.some((membership) => membership.role.systemOwner);
  if (systemOwner) return { identityId: session.identityId, systemOwner: true };
  const allowed = memberships.some((membership) => {
    const permissions = parsePermissions(membership.role.permissionsText);
    return permissions.includes("*") || permissions.includes(permission);
  });
  if (!allowed) throw new Error("forbidden");
  return { identityId: session.identityId, systemOwner: false };
}
