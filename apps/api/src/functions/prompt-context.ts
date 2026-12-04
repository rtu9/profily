import { type AppDatabase, getDatabase, OutreachRepository } from "@app/db";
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

const outreachRepo = new OutreachRepository();

const PreviewPayloadSchema = z.object({
  instructionsMarkdown: z.string().default(""),
  contextText: z.string().default(""),
});

type PromptRow = NonNullable<Awaited<ReturnType<AppDatabase["userPromptContext"]["findUnique"]>>>;

async function preserveVersion(database: AppDatabase, prompt: PromptRow) {
  const where = { identityId: prompt.identityId, version: prompt.version };
  if (await database.userPromptContextVersion.findFirst({ where })) return;
  await database.userPromptContextVersion.create({
    data: {
      ...where,
      userPromptContextId: prompt.id,
      instructionsMarkdown: prompt.instructionsMarkdown,
      contextText: prompt.contextText,
    },
  });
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
        outreachRepo.getOwnerLimits(),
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

      const limits = await outreachRepo.getOwnerLimits();
      const updatedRow = await outreachRepo.withPromptContextLock(session.identityId, async (tx) => {
        const existing = await tx.userPromptContext.findUnique({
          where: { identityId: session.identityId },
        });
        if (existing) await preserveVersion(tx, existing);
        const data = {
          instructionsMarkdown: body.instructionsMarkdown,
          contextText: body.contextText,
          timezone: body.timezone,
          version: (existing?.version ?? 0) + 1,
          automationEnabled: existing?.automationEnabled === true && placeholders.length === 0,
        };
        const updated = existing
          ? await tx.userPromptContext.update({
              where: { id: existing.id },
              data: { ...data, updatedAt: new Date() },
            })
          : await tx.userPromptContext.create({ data: { ...data, identityId: session.identityId } });
        await preserveVersion(tx, updated);
        return updated;
      });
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
    const limits = await outreachRepo.getOwnerLimits();
    const { restored, placeholders } = await outreachRepo.withPromptContextLock(
      session.identityId,
      async (tx) => {
        const target = await tx.userPromptContextVersion.findFirst({
          where: { identityId: session.identityId, version: body.version },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        });
        if (!target) throw new Error("version_not_found");
        const current = await tx.userPromptContext.findUnique({
          where: { identityId: session.identityId },
        });
        if (!current) throw new Error("prompt_context_not_found");
        const { placeholders } = renderPreviewDraft({
          instructionsMarkdown: target.instructionsMarkdown,
          contextText: target.contextText,
        });
        await preserveVersion(tx, current);
        const restored = await tx.userPromptContext.update({
          where: { id: current.id },
          data: {
            instructionsMarkdown: target.instructionsMarkdown,
            contextText: target.contextText,
            version: current.version + 1,
            automationEnabled: current.automationEnabled && placeholders.length === 0,
            updatedAt: new Date(),
          },
        });
        await preserveVersion(tx, restored);
        return { restored, placeholders };
      },
    );

    return success({
      restoredFromVersion: body.version,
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
    await outreachRepo.withPromptContextLock(session.identityId, async (database) => {
      const current = await database.userPromptContext.findUnique({
        where: { identityId: session.identityId },
      });
      if (!current) throw new Error("prompt_context_required");

      if (body.enabled) {
        const gmail = await database.gmailConnection.findFirst({
          where: { identityId: session.identityId },
        });
        if (gmail?.status !== "connected") throw new Error("gmail_not_connected");
        if (!validateIanaTimezone(current.timezone)) throw new Error("invalid_timezone");
        const { placeholders } = renderPreviewDraft({
          instructionsMarkdown: current.instructionsMarkdown,
          contextText: current.contextText,
        });
        if (placeholders.length > 0) {
          throw new Error("unresolved_placeholders");
        }
      }
      await database.userPromptContext.update({
        where: { id: current.id },
        data: { automationEnabled: body.enabled, updatedAt: new Date() },
      });
    });
    return success({ automationEnabled: body.enabled });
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
