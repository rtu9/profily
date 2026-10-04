import { CandidateRepository, getDatabase, IdentityRepository, SchemaRepository } from "@app/db";
import { PersonaSchema, VerificationCategorySchema } from "@app/domain";
import { app, type HttpRequest } from "@azure/functions";
import { z } from "zod";
import { requireSession, sessionCookie, signSession } from "../auth.js";
import { parseBody, success, toError } from "../http.js";

const FieldUpdate = z.object({
  fieldDefinitionId: z.string().min(1),
  value: z.string().max(10_000),
});
export async function schemaHandler() {
  return success(await new SchemaRepository().listEnabled());
}
app.http("schema", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "schema",
  handler: schemaHandler,
});

export async function personaHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    const body = await parseBody(request, z.object({ persona: PersonaSchema }));
    const identity = await new IdentityRepository().setPersona(session.identityId, body.persona);
    const token = await signSession({ identityId: identity.id, persona: identity.persona });
    return {
      ...success({ persona: identity.persona }),
      headers: { ...success({}).headers, "set-cookie": sessionCookie(token) },
    };
  } catch (e) {
    return toError(e);
  }
}
app.http("persona", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/persona",
  handler: personaHandler,
});

export async function candidateProfileHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    if (session.persona !== "candidate") throw new Error("forbidden");
    return success(await new CandidateRepository().getProfile(session.identityId));
  } catch (e) {
    return toError(e);
  }
}
app.http("candidate-profile", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "candidate/profile",
  handler: candidateProfileHandler,
});

export async function candidateFieldHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    if (session.persona !== "candidate") throw new Error("forbidden");
    const profile = await new CandidateRepository().getProfile(session.identityId);
    if (!profile) throw new Error("forbidden");
    const body = await parseBody(request, FieldUpdate);
    if (request.params.id !== body.fieldDefinitionId) throw new Error("forbidden");
    return success(
      await new CandidateRepository().updateDynamicField(
        profile.id,
        body.fieldDefinitionId,
        body.value,
      ),
    );
  } catch (e) {
    return toError(e);
  }
}
app.http("candidate-field", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "candidate/profile/fields/{id}",
  handler: candidateFieldHandler,
});

const VerifierProfileInput = z.object({
  organizationName: z.string().trim().min(2).max(300),
  supportedLocations: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
  supportedCategories: z.array(VerificationCategorySchema).min(1),
});

export async function verifierProfileHandler(request: HttpRequest) {
  try {
    const session = await requireSession(request);
    if (session.persona !== "verifier") throw new Error("forbidden");
    const database = getDatabase();
    if (request.method === "GET") {
      return success(
        await database.verifierProfile.findUnique({ where: { identityId: session.identityId } }),
      );
    }
    const input = await parseBody(request, VerifierProfileInput);
    return success(
      await database.verifierProfile.upsert({
        where: { identityId: session.identityId },
        update: {
          organizationName: input.organizationName,
          supportedLocationsText: JSON.stringify(input.supportedLocations),
          supportedCategoriesText: JSON.stringify(input.supportedCategories),
        },
        create: {
          identityId: session.identityId,
          organizationName: input.organizationName,
          supportedLocationsText: JSON.stringify(input.supportedLocations),
          supportedCategoriesText: JSON.stringify(input.supportedCategories),
          payoutProvider: "razorpayx",
        },
      }),
    );
  } catch (error) {
    return toError(error);
  }
}

app.http("verifier-profile", {
  methods: ["GET", "PUT"],
  authLevel: "anonymous",
  route: "me/verifier-profile",
  handler: verifierProfileHandler,
});
