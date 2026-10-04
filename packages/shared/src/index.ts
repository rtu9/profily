import { z } from "zod";

export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = { ok: false; error: { code: string; message: string; details?: unknown } };
export type ApiResult<T> = ApiSuccess<T> | ApiFailure;

export function ok<T>(data: T): ApiSuccess<T> {
  return { ok: true, data };
}

export function fail(code: string, message: string, details?: unknown): ApiFailure {
  return details === undefined
    ? { ok: false, error: { code, message } }
    : { ok: false, error: { code, message, details } };
}

export const AppModeSchema = z.enum(["production", "test", "development"]);
export type AppMode = z.infer<typeof AppModeSchema>;

export function getEnv(name: string, required = true): string {
  const value = process.env[name]?.trim();
  if (required && !value) throw new Error(`Missing required environment variable: ${name}`);
  return value ?? "";
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(label), timeoutMs);
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        controller.signal.addEventListener(
          "abort",
          () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
          { once: true },
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export function safeJsonParse<T>(value: string, schema: z.ZodType<T>): T {
  return schema.parse(JSON.parse(value));
}

export * from "./config";
