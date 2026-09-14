import assert from "node:assert/strict";
import test from "node:test";
import { ApplicationPayloadSchema } from "./types";

test("worker payload rejects excessive deadlines", () => {
  const parsed = ApplicationPayloadSchema.safeParse({
    queueItemId: "q",
    idempotencyKey: "i",
    deadlineMs: 700000,
    startUrl: "https://example.com",
    steps: [],
    values: {},
  });
  assert.equal(parsed.success, false);
});
