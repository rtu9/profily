import { CandidateRepository, getPrisma, IdentityRepository, SchemaRepository } from "@app/db";
import { PersonaSchema, VerificationCategorySchema } from "@app/domain";
import { app } from "@azure/functions";
import { z } from "zod";
import { requireSession, sessionCookie, signSession } from "../auth";
import { parseBody, success, toError } from "../http";

const FieldUpdate = z.object({
  fieldDefinitionId: z.string().min(1),
  value: z.string().max(10_000),
});
app.http("schema", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "schema",
  handler: async () => success(await new SchemaRepository().listEnabled()),
});
app.http("persona", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "me/persona",
  handler: async (request) => {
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
  },
});
app.http("candidate-profile", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "candidate/profile",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      if (session.persona !== "candidate") throw new Error("forbidden");
      return success(await new CandidateRepository().getProfile(session.identityId));
    } catch (e) {
      return toError(e);
    }
  },
});
app.http("candidate-field", {
  methods: ["PUT"],
  authLevel: "anonymous",
  route: "candidate/profile/fields/{id}",
  handler: async (request) => {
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
  },
});

const VerifierProfileInput = z.object({
  organizationName: z.string().trim().min(2).max(300),
  supportedLocations: z.array(z.string().trim().min(1).max(120)).max(100).default([]),
  supportedCategories: z.array(VerificationCategorySchema).min(1),
});

app.http("verifier-profile", {
  methods: ["GET", "PUT"],
  authLevel: "anonymous",
  route: "me/verifier-profile",
  handler: async (request) => {
    try {
      const session = await requireSession(request);
      if (session.persona !== "verifier") throw new Error("forbidden");
      const prisma = getPrisma();
      if (request.method === "GET") {
        return success(
          await prisma.verifierProfile.findUnique({ where: { identityId: session.identityId } }),
        );
      }
      const input = await parseBody(request, VerifierProfileInput);
      return success(
        await prisma.verifierProfile.upsert({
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
          },
        }),
      );
    } catch (error) {
      return toError(error);
    }
  },
});
