import { getDatabase, IdentityRepository } from "@app/db";
import type { HttpRequest } from "@azure/functions";
import { auth } from "./better-auth.js";

function headerRecord(request: HttpRequest): Record<string, string> {
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  return headers;
}

export async function requireSession(
  request: HttpRequest,
): Promise<{ identityId: string; persona: string | null }> {
  const session = await auth.api.getSession({ headers: headerRecord(request) });
  if (!session?.user?.id) throw new Error("unauthorized");

  const identity = await new IdentityRepository().findByAuthUserId(session.user.id);
  if (!identity) throw new Error("unauthorized");
  return { identityId: identity.id, persona: identity.persona ?? null };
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
