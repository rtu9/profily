import assert from "node:assert/strict";
import test from "node:test";
import { retryDelaySeconds } from "./retry";

test("application queue retry backoff is bounded exponential", () => {
  assert.equal(retryDelaySeconds(1, 60, 1800), 60);
  assert.equal(retryDelaySeconds(2, 60, 1800), 120);
  assert.equal(retryDelaySeconds(6, 60, 1800), 1800);
  assert.equal(retryDelaySeconds(50, 60, 1800), 1800);
});
