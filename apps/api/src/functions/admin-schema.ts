import { getDatabase } from "@app/db";
import {
  FieldVisibilitySchema,
  ProfileFieldStateSchema,
  ProfileFieldTypeSchema,
} from "@app/domain";
import { app, type HttpRequest } from "@azure/functions";
import { z } from "zod";
import { requireAdminPermission } from "../auth.js";
import { parseBody, success, toError } from "../http.js";

const FieldInput = z
  .object({
    key: z
      .string()
      .trim()
      .min(1)
      .max(160)
      .regex(/^[a-z][a-z0-9_.-]*$/),
    label: z.string().trim().min(1).max(120),
    description: z.string().trim().max(600).optional(),
    state: ProfileFieldStateSchema,
    type: ProfileFieldTypeSchema,
    visibility: FieldVisibilitySchema,
    maxLength: z.number().int().positive().max(10_000).nullable().optional(),
    minNumber: z.number().nullable().optional(),
    maxNumber: z.number().nullable().optional(),
    pattern: z.string().trim().max(300).nullable().optional(),
    options: z.array(z.string().trim().min(1).max(160)).max(500).default([]),
    verificationCategory: z.string().trim().max(80).nullable().optional(),
    allowRecruiterFilter: z.boolean().default(false),
    allowJobMatching: z.boolean().default(false),
    sortOrder: z.number().int().min(-100_000).max(100_000).default(0),
  })
  .superRefine((value, ctx) => {
    if (value.visibility === "protected" && value.allowRecruiterFilter) {
      ctx.addIssue({ code: "custom", message: "Protected fields cannot be recruiter filters" });
    }
    if (value.visibility === "protected" && value.allowJobMatching) {
      ctx.addIssue({ code: "custom", message: "Protected fields cannot drive job matching" });
    }
    if (["select", "multi_select"].includes(value.type) && value.options.length === 0) {
      ctx.addIssue({ code: "custom", message: "Select fields require at least one option" });
    }
  });

function data(input: z.infer<typeof FieldInput>) {
  return {
    key: input.key,
    label: input.label,
    description: input.description || null,
    state: input.state,
    type: input.type,
    visibility: input.visibility,
    maxLength: input.maxLength ?? null,
    minNumber: input.minNumber ?? null,
    maxNumber: input.maxNumber ?? null,
    pattern: input.pattern ?? null,
    optionsText: input.options.length ? JSON.stringify(input.options) : null,
    verificationCategory: input.verificationCategory ?? null,
    allowRecruiterFilter: input.allowRecruiterFilter,
    allowJobMatching: input.allowJobMatching,
    sortOrder: input.sortOrder,
  };
}

export async function adminSchemaHandler(request: HttpRequest) {
  try {
    const admin = await requireAdminPermission(request, "schema.manage");
    const database = getDatabase();
    if (request.method === "GET") {
      return success(
        await database.profileFieldDefinition.findMany({
          orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
        }),
      );
    }
    const input = await parseBody(request, FieldInput);
    const created = await database.profileFieldDefinition.create({ data: data(input) });
    await database.auditLog.create({
      data: {
        actorIdentityId: admin.identityId,
        action: "schema.field.create",
        entityType: "ProfileFieldDefinition",
        entityId: created.id,
        metadataText: JSON.stringify({ key: created.key }),
      },
    });
    return success(created, 201);
  } catch (error) {
    return toError(error);
  }
}

app.http("admin-schema", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "admin/schema",
  handler: adminSchemaHandler,
});

export async function adminSchemaFieldHandler(request: HttpRequest) {
  try {
    const admin = await requireAdminPermission(request, "schema.manage");
    const id = z.string().min(1).parse(request.params.id);
    const input = await parseBody(request, FieldInput);
    const updated = await getDatabase().profileFieldDefinition.update({
      where: { id },
      data: { ...data(input), schemaVersion: { increment: 1 } },
    });
    await getDatabase().auditLog.create({
      data: {
        actorIdentityId: admin.identityId,
        action: "schema.field.update",
        entityType: "ProfileFieldDefinition",
        entityId: updated.id,
        metadataText: JSON.stringify({ key: updated.key, schemaVersion: updated.schemaVersion }),
      },
    });
    return success(updated);
  } catch (error) {
    return toError(error);
  }
}

app.http("admin-schema-field", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "admin/schema/{id}",
  handler: adminSchemaFieldHandler,
});
