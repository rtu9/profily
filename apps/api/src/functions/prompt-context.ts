import { getDatabase } from "@app/db";
import {
  AutomationToggleSchema,
  PromptContextInputSchema,
  detectUnresolvedPlaceholders,
  renderPreviewDraft,
  validateIanaTimezone,
} from "@app/domain";
import { z } from "zod";
import { requireSession } from "../auth.js";
import { app, type HttpRequest } from "../floci-app.js";
import { parseBody, success, toError } from "../http.js";

const RestoreVersionSchema = z.object({
  version: z.number().int().positive(),
});

const PreviewPayloadSchema = z.object({
  instructionsMarkdown: z.string().default(""),
  contextText: z.string().default(""),
});

async function getOwnerLimits(database: ReturnType<typeof getDatabase>) {
  const [sessionsRow, sendsRow] = await Promise.all([
    database.appSetting.findUnique({
      where: { key: "outreach.free_tier.daily_research_sessions_limit" },
    }),
    database.appSetting.findUnique({
      where: { key: "outreach.free_tier.daily_sends_limit" },
    }),
  ]);
  const dailyResearchSessions = sessionsRow && /^\\d+$/.test(sessionsRow.valueText) ? Number(sessionsRow.valueText) : NaN;
  const dailySends = sendsRow && /^\\d+$/.test(sendsRow.valueText) ? Number(sendsRow.valueText) : NaN;
  if (!Number.isSafeInteger(dailyResearchSessions) || dailyResearchSessions <= 0) {
    throw new Error("invalid_daily_research_sessions_limit_setting");
  }
  if (!Number.isSafeInteger(dailySends) || dailySends <= 0) {
    throw new Error("invalid_daily_sends_limit_setting");
  }
  return { dailyResearchSessions, dailySends };
}

// 1. GET /api/me/prompt-context and PUT /api/me/prompt-context
export async function promptContextHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const database = getDatabase();

    if (request.method === "GET") {
      const [promptRow, gmailRow, limits] = await Promise.all([
        database.userPromptContext.findUnique({
          where: { identityId: session.identityId },
        }),
        database.gmailConnection.findFirst({
          where: { identityId: session.identityId },
        }),
        getOwnerLimits(database),
      ]);

      const instructions = promptRow?.instructionsMarkdown ?? "";
      const context = promptRow?.contextText ?? "";
      const preview = renderPreviewDraft({
        instructionsMarkdown: instructions,
        contextText: context,
      });

      return success({
        instructionsMarkdown: instructions,
        contextText: context,
        timezone: promptRow?.timezone ?? "UTC",
        automationEnabled: promptRow?.automationEnabled ?? false,
        version: promptRow?.version ?? 0,
        updatedAt: promptRow?.updatedAt ?? null,
        placeholders: preview.placeholders,
        limits,
        gmailConnected: Boolean(gmailRow && gmailRow.status === "connected"),
      });
    }

    if (request.method === "PUT") {
      const body = await parseBody(request, PromptContextInputSchema);
      const preview = renderPreviewDraft({
        instructionsMarkdown: body.instructionsMarkdown,
        contextText: body.contextText,
      });
      const placeholders = preview.placeholders;

      const existing = await database.userPromptContext.findUnique({
        where: { identityId: session.identityId },
      });

      let updatedRow: any;
      if (existing) {
        // Archive existing version
        await database.userPromptContextVersion.create({
          data: {
            userPromptContextId: existing.id,
            identityId: session.identityId,
            instructionsMarkdown: existing.instructionsMarkdown,
            contextText: existing.contextText,
            version: existing.version,
          },
        });

        const nextVersion = existing.version + 1;
        // Pause/disable policy: if automation was enabled but newly saved content contains unresolved placeholders, disable it
        const shouldDisable = existing.automationEnabled && placeholders.length > 0;
        const automationEnabled = shouldDisable ? false : existing.automationEnabled;

        updatedRow = await database.userPromptContext.update({
          where: { id: existing.id },
          data: {
            instructionsMarkdown: body.instructionsMarkdown,
            contextText: body.contextText,
            timezone: body.timezone,
            version: nextVersion,
            automationEnabled,
            updatedAt: new Date(),
          },
        });
      } else {
        // Create initial record
        updatedRow = await database.userPromptContext.create({
          data: {
            identityId: session.identityId,
            instructionsMarkdown: body.instructionsMarkdown,
            contextText: body.contextText,
            timezone: body.timezone,
            version: 1,
            automationEnabled: false,
          },
        });

        await database.userPromptContextVersion.create({
          data: {
            userPromptContextId: updatedRow.id,
            identityId: session.identityId,
            instructionsMarkdown: body.instructionsMarkdown,
            contextText: body.contextText,
            version: 1,
          },
        });
      }

      const limits = await getOwnerLimits(database);
      return success({
        instructionsMarkdown: updatedRow.instructionsMarkdown,
        contextText: updatedRow.contextText,
        timezone: updatedRow.timezone,
        automationEnabled: updatedRow.automationEnabled,
        version: updatedRow.version,
        updatedAt: updatedRow.updatedAt,
        placeholders,
        limits,
      });
    }

    throw new Error("method_not_allowed");
  } catch (err) {
    return toError(err);
  }
}

// 2. GET /api/me/prompt-context/versions
export async function promptContextVersionsHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const database = getDatabase();

    const versions = await database.userPromptContextVersion.findMany({
      where: { identityId: session.identityId },
      orderBy: { version: "desc" },
      take: 50,
    });

    return success({
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        instructionsMarkdown: v.instructionsMarkdown,
        contextText: v.contextText,
        createdAt: v.createdAt,
      })),
    });
  } catch (err) {
    return toError(err);
  }
}

// 3. POST /api/me/prompt-context/restore
export async function promptContextRestoreHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const body = await parseBody(request, RestoreVersionSchema);
    const database = getDatabase();

    const targetVersion = await database.userPromptContextVersion.findFirst({
      where: {
        identityId: session.identityId,
        version: body.version,
      },
    });

    if (!targetVersion) {
      throw new Error("version_not_found");
    }

    const current = await database.userPromptContext.findUnique({
      where: { identityId: session.identityId },
    });

    if (!current) {
      throw new Error("prompt_context_not_found");
    }

    // Archive current before restore
    await database.userPromptContextVersion.create({
      data: {
        userPromptContextId: current.id,
        identityId: session.identityId,
        instructionsMarkdown: current.instructionsMarkdown,
        contextText: current.contextText,
        version: current.version,
      },
    });

    const nextVersion = current.version + 1;
    const preview = renderPreviewDraft({
      instructionsMarkdown: targetVersion.instructionsMarkdown,
      contextText: targetVersion.contextText,
    });
    const placeholders = preview.placeholders;
    const automationEnabled = placeholders.length > 0 ? false : current.automationEnabled;

    const restored = await database.userPromptContext.update({
      where: { id: current.id },
      data: {
        instructionsMarkdown: targetVersion.instructionsMarkdown,
        contextText: targetVersion.contextText,
        version: nextVersion,
        automationEnabled,
        updatedAt: new Date(),
      },
    });

    const limits = await getOwnerLimits(database);

    return success({
      restoredFromVersion: targetVersion.version,
      instructionsMarkdown: restored.instructionsMarkdown,
      contextText: restored.contextText,
      timezone: restored.timezone,
      automationEnabled: restored.automationEnabled,
      version: restored.version,
      updatedAt: restored.updatedAt,
      placeholders,
      limits,
    });
  } catch (err) {
    return toError(err);
  }
}

// 4. POST /api/me/prompt-context/preview
export async function promptContextPreviewHandler(request: HttpRequest) {
  try {
    await requireSession(request);
    const body = await parseBody(request, PreviewPayloadSchema);

    const preview = renderPreviewDraft({
      instructionsMarkdown: body.instructionsMarkdown,
      contextText: body.contextText,
    });

    return success({
      subject: preview.subject,
      bodyMarkdown: preview.bodyMarkdown,
      placeholders: preview.placeholders,
      valid: preview.valid,
    });
  } catch (err) {
    return toError(err);
  }
}

// 5. POST /api/me/automation/toggle
export async function automationToggleHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const body = await parseBody(request, AutomationToggleSchema);
    const database = getDatabase();

    const current = await database.userPromptContext.findUnique({
      where: { identityId: session.identityId },
    });

    if (!current) {
      throw new Error("prompt_context_required");
    }

    if (body.enabled) {
      // Must have connected Gmail
      const gmail = await database.gmailConnection.findFirst({
        where: { identityId: session.identityId },
      });
      if (!gmail || gmail.status !== "connected") {
        throw new Error("gmail_not_connected");
      }

      // Validate timezone
      if (!validateIanaTimezone(current.timezone)) {
        throw new Error("invalid_timezone");
      }

      // Validate unresolved placeholders
      const preview = renderPreviewDraft({
        instructionsMarkdown: current.instructionsMarkdown,
        contextText: current.contextText,
      });
      if (preview.placeholders.length > 0) {
        throw new Error("unresolved_placeholders");
      }

      // Validate minimum instructions length
      if (current.instructionsMarkdown.trim().length < 10) {
        throw new Error("instructions_too_short");
      }

      await database.userPromptContext.update({
        where: { id: current.id },
        data: { automationEnabled: true, updatedAt: new Date() },
      });

      return success({ automationEnabled: true });
    }

    // Disabling / pausing automation
    await database.userPromptContext.update({
      where: { id: current.id },
      data: { automationEnabled: false, updatedAt: new Date() },
    });

    return success({ automationEnabled: false });
  } catch (err) {
    return toError(err);
  }
}

app.http("me-prompt-context", {
  methods: ["GET", "PUT"],
  authLevel: "anonymous",
  route: "me/prompt-context",
  handler: promptContextHandler,
});

app.http("me-prompt-context-versions", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "me/prompt-context/versions",
  handler: promptContextVersionsHandler,
});

app.http("me-prompt-context-restore", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/prompt-context/restore",
  handler: promptContextRestoreHandler,
});

app.http("me-prompt-context-preview", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/prompt-context/preview",
  handler: promptContextPreviewHandler,
});

app.http("me-automation-toggle", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/automation/toggle",
  handler: automationToggleHandler,
});
