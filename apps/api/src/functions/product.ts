import { getDatabase } from "@app/db";
import { canRecruiterFilterField, normalizeSearchText } from "@app/domain";
import { z } from "zod";
import { requireSession } from "../auth.js";
import { app, type HttpRequest } from "../floci-app.js";
import { parseBody, success, toError } from "../http.js";

const CandidateSettings = z.object({
  recruiterDiscoverable: z.boolean().optional(),
  autoApplyEnabled: z.boolean().optional(),
});

function autoApplySupported(): boolean {
  const value = process.env.AUTO_APPLY_SUPPORT_ENABLED?.trim();
  if (value === "true") return true;
  if (value === "false" || !value) return false;
  throw new Error("AUTO_APPLY_SUPPORT_ENABLED must be exactly true or false");
}

export async function candidateDashboard(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    if (session.persona !== "candidate") throw new Error("forbidden");
    const database = getDatabase();
    const supportsAutoApply = autoApplySupported();
    const profile = await database.candidateProfile.findUnique({
      where: { identityId: session.identityId },
      include: { fieldValues: true },
    });
    if (!profile) throw new Error("forbidden");
    let recruiterDiscoverable = profile.recruiterDiscoverable;
    let autoApplyEnabled = profile.autoApplyEnabled;
    if (request.method === "PATCH") {
      const body = await parseBody(request, CandidateSettings);
      const data: { recruiterDiscoverable?: boolean; autoApplyEnabled?: boolean } = {};
      if (body.recruiterDiscoverable !== undefined) {
        data.recruiterDiscoverable = body.recruiterDiscoverable;
        recruiterDiscoverable = body.recruiterDiscoverable;
      }
      if (body.autoApplyEnabled !== undefined) {
        if (body.autoApplyEnabled && !supportsAutoApply) throw new Error("auto_apply_unavailable");
        data.autoApplyEnabled = body.autoApplyEnabled;
        autoApplyEnabled = body.autoApplyEnabled;
      }
      await database.candidateProfile.update({
        where: { id: profile.id },
        data,
      });
    }
    const [enabledFields, ledger, attestations] = await Promise.all([
      database.profileFieldDefinition.count({
        where: { NOT: { state: "disabled" }, visibility: { not: "protected" } },
      }),
      database.applicationLedger.findMany({
        where: { candidateId: profile.id },
        include: { jobSnapshot: true },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      database.verificationAttestation.findMany({
        where: { candidateId: profile.id, staleAt: null },
      }),
    ]);
    const now = Date.now();
    const currentAttestations = attestations.filter(
      (a: any) => a.verifiedAt.getTime() + a.freshnessDays * 86_400_000 > now,
    ).length;
    const completed = new Set(
      profile.fieldValues
        .filter((v: any) => v.valueText.trim())
        .map((v: any) => v.fieldDefinitionId),
    ).size;
    return success({
      recruiterDiscoverable,
      autoApplyEnabled,
      autoApplySupported: supportsAutoApply,
      profileCompletion: enabledFields
        ? Math.min(100, Math.round((completed / enabledFields) * 100))
        : 0,
      currentAttestations,
      applications: ledger.map((row) => ({
        id: row.id,
        company: row.jobSnapshot.employerName,
        title: row.jobSnapshot.title,
        status: row.status,
        appliedAt: (row.submittedAt ?? row.attemptedAt ?? row.createdAt).toISOString(),
      })),
    });
  } catch (error) {
    return toError(error);
  }
}

app.http("candidate-dashboard", {
  methods: ["GET", "PATCH"],
  authLevel: "anonymous",
  route: "candidate/dashboard",
  handler: candidateDashboard,
});

const recruiterFilters = {
  location: "location.current",
  skill: "skills.primary",
  workCountry: "work.authorization_countries",
} as const;

export async function recruiterSearch(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    if (session.persona !== "recruiter") throw new Error("forbidden");
    const database = getDatabase();
    const recruiter = await database.recruiterProfile.findUnique({
      where: { identityId: session.identityId },
    });
    if (recruiter?.approvalStatus !== "approved") throw new Error("forbidden");
    const q = normalizeSearchText((request.query.get("q") ?? "").slice(0, 200));
    const verifiedOnly = request.query.get("verified") === "true";
    const filters = Object.entries(recruiterFilters).flatMap(([param, key]) => {
      const raw = request.query.get(param)?.trim();
      if (!raw) return [];
      if (raw.length > 120 || (param === "workCountry" && !/^[a-z]{2}$/i.test(raw)))
        throw new Error("invalid_recruiter_filter");
      return [{ key, value: normalizeSearchText(raw), exact: param === "workCountry" }];
    });
    const candidates = await database.candidateProfile.findMany({
      where: {
        recruiterDiscoverable: true,
        blacklistedBy: { none: { recruiterId: recruiter.id } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      include: {
        identity: { select: { displayName: true } },
        employments: { orderBy: { startDate: "desc" }, take: 1 },
        fieldValues: {
          where: {
            fieldDefinition: {
              visibility: { in: ["recruiter_visible", "recruiter_searchable"] },
              state: { not: "disabled" },
            },
          },
          include: { fieldDefinition: true },
        },
        attestations: { where: { staleAt: null }, orderBy: { verifiedAt: "desc" } },
      },
      take: 250,
    });
    const now = Date.now();
    const rows = candidates
      .map((candidate) => {
        const fieldValues = candidate.fieldValues || [];
        const attestations = candidate.attestations || [];
        const employments = candidate.employments || [];
        const fields = new Map<string, string>(
          fieldValues.map((v: any) => [v.fieldDefinition?.key || "", v.valueText]),
        );
        const searchable = new Map<string, string>(
          fieldValues.filter((v: any) => v.fieldDefinition &&
            canRecruiterFilterField(v.fieldDefinition) &&
            !v.fieldDefinition.key.startsWith("demographic."))
            .map((v: any) => [v.fieldDefinition.key, v.valueText]),
        );
        const verified = attestations.some(
          (a: any) =>
            a.verifiedAt && a.outcome === "verified" &&
            typeof a.verifiedValueHash === "string" &&
            fieldValues.some((v: any) => v.fieldDefinitionId === a.fieldDefinitionId &&
              v.valueHash === a.verifiedValueHash) &&
            new Date(a.verifiedAt).getTime() + (a.freshnessDays || 0) * 86_400_000 > now,
        );
        return {
          searchable,
          row: {
            id: candidate.id,
            name: candidate.identity?.displayName || fields.get("identity.full_name") || "Candidate",
            title: employments[0]?.roleTitle || employments[0]?.title || "",
            location: fields.get("location.current") || employments[0]?.locationText || "",
            skills: fields.get("skills.primary") || "",
            verified,
          },
        };
      })
      .filter(
        ({ row, searchable }) =>
          (!verifiedOnly || row.verified) &&
          (!q || normalizeSearchText([row.name, row.title, ...searchable.values()].join(" ")).includes(q)) &&
          filters.every(({ key, value, exact }) => {
            const field = normalizeSearchText(searchable.get(key) ?? "");
            return exact ? field.split(" ").includes(value) : Boolean(value) && field.includes(value);
          }),
      )
      .map(({ row }) => row);
    return success(rows);
  } catch (error) {
    return toError(error);
  }
}

app.http("recruiter-search", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "recruiter/candidates",
  handler: recruiterSearch,
});

export async function recruiterHideCandidate(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    if (session.persona !== "recruiter") throw new Error("forbidden");
    const candidateId = z.string().min(1).parse(request.params.id);
    const database = getDatabase();
    const recruiter = await database.recruiterProfile.findUnique({
      where: { identityId: session.identityId },
    });
    if (recruiter?.approvalStatus !== "approved") throw new Error("forbidden");
    await database.recruiterCandidateBlacklist.upsert({
      where: { recruiterId_candidateId: { recruiterId: recruiter.id, candidateId } },
      update: {},
      create: { recruiterId: recruiter.id, candidateId },
    });
    return success({ hidden: true });
  } catch (error) {
    return toError(error);
  }
}

app.http("recruiter-hide-candidate", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "recruiter/candidates/{id}/hide",
  handler: recruiterHideCandidate,
});
