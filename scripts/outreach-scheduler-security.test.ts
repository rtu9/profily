import assert from "node:assert/strict";
import test from "node:test";
import azFuncPkg, { type HttpRequest as AzHttpRequest } from "@azure/functions";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};
const credential = "test-only-scheduler-credential";
process.env.OUTREACH_SCHEDULER_SECRET = credential;
process.env.APP_MODE = "test";
process.env.APP_SLUG = "test-app";
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:5432/test";
process.env.GOOGLE_CLIENT_ID = "test-client";
process.env.GOOGLE_CLIENT_SECRET = "test-secret";
const { dispatcherTickHandler, workerProcessNextHandler } =
  await import("../apps/api/src/functions/outreach-scheduler.js");

test("worker reports unavailable when queue storage is missing", async () => {
  const request = new HttpRequest({
    method: "POST",
    url: "http://localhost/api/internal/outreach/worker/process-next",
    headers: { authorization: `Bearer ${credential}` },
  });
  delete process.env.AZURE_STORAGE_CONNECTION_STRING;
  delete process.env.FLOCI_FUNCTION_STORAGE_CONNECTION_STRING;
  const response = await workerProcessNextHandler(request);
  assert.equal(response.status, 503);
});

test("dispatcher rejects an invalid batch rather than silently using defaults", async () => {
  const request = new HttpRequest({
    method: "POST",
    url: "http://localhost/api/internal/outreach/dispatcher/tick",
    headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" },
    body: { string: JSON.stringify({ batchSize: -1 }) },
  });
  const response = await dispatcherTickHandler(request);
  assert.equal(response.status, 400);
});
