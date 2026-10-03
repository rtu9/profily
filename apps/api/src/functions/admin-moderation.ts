import { getDatabase } from "@app/db";
import { app, type HttpRequest } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { parseBody, success, toError } from "../http.js";

const ApprovalStatus = z.enum(["pending", "approved", "suspended", "rejected"]);
const UpdateApproval = z.object({
  status: ApprovalStatus,
  notes: z.string().trim().max(2000).optional(),
});

export async function adminModerationList(request: HttpRequest) {
  try {
    await requireAdminPermission(request, "users.moderate");
    const database = getDatabase();
    const [recruiters, verifiers] = await Promise.all([
      database.recruiterProfile.findMany({
        include: {
          identity: {
            select: {
              id: true,
              displayEmail: true,
              displayName: true,
              status: true,
              createdAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
      database.verifierProfile.findMany({
        include: {
          identity: {
            select: {
              id: true,
              displayEmail: true,
              displayName: true,
              status: true,
              createdAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
    ]);
    return success({ recruiters, verifiers });
  } catch (error) {
    return toError(error);
  }
}

app.http("admin-moderation-list", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "admin/moderation",
  handler: adminModerationList,
});

export async function adminModerationRecruiter(request: HttpRequest) {
  try {
    await requireAdminPermission(request, "users.moderate");
    const id = z.string().min(1).parse(request.params.id);
    const body = await parseBody(request, UpdateApproval);
    const updated = await getDatabase().recruiterProfile.update({
      where: { id },
      data: {
        approvalStatus: body.status,
        approvalNotes: body.notes ?? null,
        approvedAt: body.status === "approved" ? new Date() : null,
      },
    });
    return success(updated);
  } catch (error) {
    return toError(error);
  }
}

app.http("admin-moderation-recruiter", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "admin/moderation/recruiters/{id}",
  handler: adminModerationRecruiter,
});

export async function adminModerationVerifier(request: HttpRequest) {
  try {
    await requireAdminPermission(request, "users.moderate");
    const id = z.string().min(1).parse(request.params.id);
    const body = await parseBody(request, UpdateApproval);
    const updated = await getDatabase().verifierProfile.update({
      where: { id },
      data: { approvalStatus: body.status },
    });
    return success(updated);
  } catch (error) {
    return toError(error);
  }
}

app.http("admin-moderation-verifier", {
  methods: ["PATCH"],
  authLevel: "anonymous",
  route: "admin/moderation/verifiers/{id}",
  handler: adminModerationVerifier,
});
