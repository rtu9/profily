import { CandidateRepository, IdentityRepository, SchemaRepository } from "@app/db";
import { PersonaSchema } from "@app/domain";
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
