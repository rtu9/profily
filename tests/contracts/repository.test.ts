import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

// Keep this as a separate test so CI cannot accidentally drop the contract gate
// while refactoring the root script list.
test("repository contract script passes", () => {
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/verify-repo-contract.ts"],
    { cwd: process.cwd(), encoding: "utf8" },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
