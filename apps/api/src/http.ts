import { fail, ok } from "@app/shared";
import type { HttpRequest, HttpResponseInit } from "@azure/functions";
import { ZodError, type ZodType } from "zod";

export function json(status: number, body: unknown): HttpResponseInit {
  return {
    status,
    jsonBody: body,
    headers: { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" },
  };
}
export async function parseBody<T>(request: HttpRequest, schema: ZodType<T>): Promise<T> {
  return schema.parse(await request.json());
}
export function toError(error: unknown): HttpResponseInit {
  if (error instanceof ZodError)
    return json(400, fail("validation_error", "Request validation failed", error.issues));
  if (error instanceof Error) {
    if (error.message === "unauthorized")
      return json(401, fail("unauthorized", "Authentication required"));
    if (error.message === "forbidden") return json(403, fail("forbidden", "Permission denied"));
    if (error.message === "persona_already_selected")
      return json(409, fail("persona_conflict", "An email can have exactly one account role"));
    return json(500, fail("internal_error", "Request failed"));
  }
  return json(500, fail("internal_error", "Request failed"));
}
export function success<T>(data: T, status = 200) {
  return json(status, ok(data));
}
