import { fail, ok } from "@app/shared";
import type { HttpRequest, HttpResponseInit } from "@azure/functions";
import { ZodError, type ZodType } from "zod";

export function json(status: number, body: unknown): HttpResponseInit {
  return {
    status,
    jsonBody: body,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
      vary: "Origin",
    },
  };
}

export async function parseBody<T>(request: HttpRequest, schema: ZodType<T>): Promise<T> {
  return schema.parse(await request.json());
}

export function toError(error: unknown): HttpResponseInit {
  if (error instanceof ZodError) {
    return json(400, fail("validation_error", "Request validation failed", error.issues));
  }

  if (error instanceof Error) {
    if (error.message === "unauthorized") {
      return json(401, fail("unauthorized", "Authentication required"));
    }
    if (error.message === "forbidden") {
      return json(403, fail("forbidden", "Permission denied"));
    }
    if (error.message === "persona_already_selected") {
      return json(409, fail("persona_conflict", "An email can have exactly one account role"));
    }

    // Expected domain error codes (safe single-word alphanumeric identifiers)
    if (/^[a-z0-9_]+$/.test(error.message)) {
      return json(400, fail(error.message, error.message));
    }

    console.error("[api] Internal error:", error);
    const isDev = process.env.APP_MODE === "development";
    const message = isDev ? error.message : "Internal server error";
    return json(500, fail("internal_error", message));
  }

  console.error("[api] Unknown internal error:", error);
  return json(500, fail("internal_error", "Internal server error"));
}

export function success<T>(data: T, status = 200) {
  return json(status, ok(data));
}
