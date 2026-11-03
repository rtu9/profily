import { OutreachRepository } from "@app/db";
import { executeOutreachPipeline, renderPreviewDraft } from "@app/domain";
import { fail } from "@app/shared";
import { z } from "zod";
import { requireSession } from "../auth.js";
import { app, type HttpRequest } from "../floci-app.js";
import { json, parseBody, success, toError } from "../http.js";
import { agentOrbit, searchProvider } from "../runtime.js";

const outreachRepo = new OutreachRepository();

const CreateSuppressionSchema = z
  .object({
    email: z.string().email().optional(),
    domain: z.string().min(1).optional(),
    reason: z.string().default("opt_out"),
  })
  .refine((data) => Boolean(data.email || data.domain), {
    message: "Either email or domain must be provided",
  });

// 1. POST /api/me/outreach/runs and GET /api/me/outreach/runs
export async function outreachRunsHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);

    if (request.method === "GET") {
      const runs = await outreachRepo.listRuns(session.identityId);
      return success({ runs });
    }

    if (request.method === "POST") {
      // 1. Verify prompt context exists
      const promptRow = await outreachRepo.getPromptContext(session.identityId);
      if (
        !promptRow ||
        !promptRow.instructionsMarkdown?.trim() ||
        promptRow.instructionsMarkdown.trim().length < 10
      ) {
        return json(
          400,
          fail(
            "missing_prompt_context",
            "Outreach instructions must be configured before running research",
          ),
        );
      }

      // 2. Check for unresolved placeholders
      const preview = renderPreviewDraft({
        instructionsMarkdown: promptRow.instructionsMarkdown,
        contextText: promptRow.contextText || "",
      });
      if (!preview.valid || preview.placeholders.length > 0) {
        return json(
          400,
          fail(
            "unresolved_placeholders",
            `Cannot run research with unresolved placeholders: ${preview.placeholders.join(", ")}`,
            { placeholders: preview.placeholders },
          ),
        );
      }

      // 3. Check daily research quota against Owner settings
      const timezone = promptRow.timezone || "UTC";
      const [ownerLimits, todayCount] = await Promise.all([
        outreachRepo.getOwnerLimits(),
        outreachRepo.getTodayResearchSessionsCount(session.identityId, timezone),
      ]);

      if (todayCount >= ownerLimits.dailyResearchSessions) {
        return json(
          429,
          fail(
            "daily_research_quota_exceeded",
            `Daily research sessions limit of ${ownerLimits.dailyResearchSessions} reached for today.`,
            { limit: ownerLimits.dailyResearchSessions, used: todayCount },
          ),
        );
      }

      // 4. Create run in DB
      const run = await outreachRepo.createRun(session.identityId, "planning");

      // 5. Gather suppressions & existing contacts for tenant isolation and deduplication
      const [suppressions, existingContactEmails] = await Promise.all([
        outreachRepo.listSuppressions(session.identityId),
        outreachRepo.getExistingContactEmails(session.identityId),
      ]);

      try {
        // Execute staged research and generation pipeline
        const searchPort = searchProvider();
        const aiPort = agentOrbit();

        await outreachRepo.updateRun(run.id, session.identityId, { stage: "researching" });

        const pipelineResult = await executeOutreachPipeline({
          instructionsMarkdown: promptRow.instructionsMarkdown,
          contextText: promptRow.contextText || "",
          searchPort,
          aiPort,
          maxCandidates: 10,
          suppressions,
          existingContactEmails,
        });

        await outreachRepo.updateRun(run.id, session.identityId, { stage: "validating" });

        // Save accepted results
        const savedDrafts = await outreachRepo.saveResearchResults(
          session.identityId,
          run.id,
          pipelineResult.validation.accepted,
        );

        // Update run to completed
        await outreachRepo.updateRun(run.id, session.identityId, {
          status: "completed",
          stage: "completed",
          completedAt: new Date(),
        });

        return success({
          runId: run.id,
          status: "completed",
          stage: "completed",
          queries: pipelineResult.queries,
          sourcesCount: pipelineResult.sources.length,
          acceptedCount: pipelineResult.validation.accepted.length,
          rejectedCount: pipelineResult.validation.rejected.length,
          drafts: savedDrafts,
        });
      } catch (pipelineErr) {
        const errorMsg = pipelineErr instanceof Error ? pipelineErr.message : String(pipelineErr);
        await outreachRepo.updateRun(run.id, session.identityId, {
          status: "failed",
          stage: "failed",
          errorMessage: errorMsg,
          completedAt: new Date(),
        });

        return json(
          502,
          fail("research_pipeline_failed", `Research pipeline failed: ${errorMsg}`, {
            runId: run.id,
          }),
        );
      }
    }

    return json(405, fail("method_not_allowed", "Method not allowed"));
  } catch (error) {
    return toError(error);
  }
}

// 2. GET /api/me/outreach/runs/:id
export async function outreachRunDetailHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const runId = pathParts[pathParts.length - 1];

    if (!runId) {
      return json(400, fail("missing_run_id", "Run ID is required"));
    }

    const run = await outreachRepo.getRun(runId, session.identityId);
    if (!run) {
      return json(404, fail("run_not_found", "Run not found or access denied"));
    }

    return success({ run });
  } catch (error) {
    return toError(error);
  }
}

// 3. GET /api/me/outreach/drafts
export async function outreachDraftsHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const drafts = await outreachRepo.listDrafts(session.identityId);
    return success({ drafts });
  } catch (error) {
    return toError(error);
  }
}

// 4. POST /api/me/outreach/runs/:id/retry
export async function outreachRunRetryHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    // Path shape: /api/me/outreach/runs/:id/retry
    const runId = parts[parts.length - 2];

    if (!runId) {
      return json(400, fail("missing_run_id", "Run ID is required"));
    }

    const existingRun = await outreachRepo.getRun(runId, session.identityId);
    if (!existingRun) {
      return json(404, fail("run_not_found", "Run not found"));
    }

    // Reset status to running and re-invoke pipeline
    await outreachRepo.updateRun(runId, session.identityId, {
      status: "running",
      stage: "planning",
      errorMessage: null,
    });

    const promptRow = await outreachRepo.getPromptContext(session.identityId);
    if (!promptRow || !promptRow.instructionsMarkdown) {
      return json(400, fail("missing_prompt_context", "Missing prompt instructions"));
    }

    const [suppressions, existingContactEmails] = await Promise.all([
      outreachRepo.listSuppressions(session.identityId),
      outreachRepo.getExistingContactEmails(session.identityId),
    ]);

    try {
      const searchPort = searchProvider();
      const aiPort = agentOrbit();

      const pipelineResult = await executeOutreachPipeline({
        instructionsMarkdown: promptRow.instructionsMarkdown,
        contextText: promptRow.contextText || "",
        searchPort,
        aiPort,
        suppressions,
        existingContactEmails,
      });

      const savedDrafts = await outreachRepo.saveResearchResults(
        session.identityId,
        runId,
        pipelineResult.validation.accepted,
      );

      await outreachRepo.updateRun(runId, session.identityId, {
        status: "completed",
        stage: "completed",
        completedAt: new Date(),
      });

      return success({
        runId,
        status: "completed",
        acceptedCount: pipelineResult.validation.accepted.length,
        drafts: savedDrafts,
      });
    } catch (retryErr) {
      const errorMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
      await outreachRepo.updateRun(runId, session.identityId, {
        status: "failed",
        stage: "failed",
        errorMessage: errorMsg,
        completedAt: new Date(),
      });
      return json(502, fail("retry_pipeline_failed", `Retry failed: ${errorMsg}`));
    }
  } catch (error) {
    return toError(error);
  }
}

// 5. GET /api/me/outreach/suppressions and POST /api/me/outreach/suppressions
export async function outreachSuppressionsHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);

    if (request.method === "GET") {
      const suppressions = await outreachRepo.listSuppressions(session.identityId);
      return success({ suppressions });
    }

    if (request.method === "POST") {
      const body = await parseBody(request, CreateSuppressionSchema);
      const created = await outreachRepo.addSuppression(session.identityId, body);
      return success({ suppression: created });
    }

    return json(405, fail("method_not_allowed", "Method not allowed"));
  } catch (error) {
    return toError(error);
  }
}

// Route registrations in Azure Functions
app.http("outreachRuns", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "me/outreach/runs",
  handler: outreachRunsHandler,
});

app.http("outreachRunDetail", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "me/outreach/runs/{id}",
  handler: outreachRunDetailHandler,
});

app.http("outreachDrafts", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "me/outreach/drafts",
  handler: outreachDraftsHandler,
});

app.http("outreachRunRetry", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/outreach/runs/{id}/retry",
  handler: outreachRunRetryHandler,
});

app.http("outreachSuppressions", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "me/outreach/suppressions",
  handler: outreachSuppressionsHandler,
});
