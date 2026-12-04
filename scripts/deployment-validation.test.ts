import assert from "node:assert/strict";
import { test } from "node:test";
import { devNull } from "node:os";
import { readFileSync } from "node:fs";
import {
  assertNonDestructivePlan,
  deploymentValidationEnvironment,
} from "./deployment-validation.js";

test("the release gate rejects Terraform deletion and replacement actions", () => {
  for (const actions of [["delete"], ["delete", "create"], ["create", "delete"]]) {
    assert.throws(
      () => assertNonDestructivePlan({ resource_changes: [{ change: { actions } }] }),
      /terraform_plan_contains_removal_or_replacement/,
    );
  }
  assert.doesNotThrow(() =>
    assertNonDestructivePlan({
      resource_changes: [{ change: { actions: ["update"] } }, { change: { actions: ["create"] } }],
    }),
  );
});

test("deployment validation excludes production credentials and dotenv files", () => {
  const result = deploymentValidationEnvironment({
    PATH: "/tools",
    DATABASE_URL: "postgresql://production/db",
    GOOGLE_CLIENT_SECRET: "production-google-secret",
    AGENTORBIT_API_KEY: "production-ai-key",
    TF_VAR_database_url: "production-database-secret",
    LOCAL_VALIDATION_DATABASE_URL: "postgresql://postgres@127.0.0.1/app",
    LOCAL_VALIDATION_STORAGE_CONNECTION_STRING: "QueueEndpoint=http://127.0.0.1:4578/test-queue;",
  });
  assert.equal(result.DATABASE_URL, "postgresql://postgres@127.0.0.1/app");
  assert.equal(result.APP_MODE, "test");
  assert.equal(result.DOTENV_CONFIG_PATH, devNull);
  assert.equal(result.AGENTORBIT_API_KEY, undefined);
  assert.equal(result.TF_VAR_database_url, undefined);
  assert.equal(JSON.stringify(result).includes("production-google-secret"), false);
});

test("deployment validation rejects remote or missing validation databases", () => {
  assert.throws(
    () => deploymentValidationEnvironment({}),
    /LOCAL_VALIDATION_DATABASE_URL_required/,
  );
  assert.throws(
    () =>
      deploymentValidationEnvironment({
        LOCAL_VALIDATION_DATABASE_URL: "postgresql://database.neon.tech/production",
      }),
    /validation_database_must_be_local/,
  );
});

test("deployment validation rejects production queue endpoints", () => {
  assert.throws(
    () =>
      deploymentValidationEnvironment({
        LOCAL_VALIDATION_DATABASE_URL: "postgresql://postgres@127.0.0.1/app",
        LOCAL_VALIDATION_STORAGE_CONNECTION_STRING:
          "QueueEndpoint=https://production.queue.core.windows.net;",
      }),
    /validation_storage_must_be_local/,
  );
});

test("protected production deployment targets PostgreSQL without requiring legacy SQL secrets", () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/deploy-production.yml", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /DATABASE_URL:.*secrets\.DATABASE_URL/);
  assert.match(workflow, /OUTREACH_SCHEDULER_SECRET:.*secrets\.OUTREACH_SCHEDULER_SECRET/);
  assert.match(workflow, /OUTREACH_SUPPORT_ENABLED:.*vars\.OUTREACH_SUPPORT_ENABLED/);
  assert.match(workflow, /AZURE_LOCATION DATABASE_URL DATABASE_MIGRATION_TRANSPORT/);
  assert.match(workflow, /DATABASE_MIGRATION_URL:.*secrets\.DATABASE_MIGRATION_URL/);
  assert.match(workflow, /apply_changes:[\s\S]+?default: false/);
  assert.doesNotMatch(workflow, /AZURE_LOCATION AZURE_SQL_ADMIN_LOGIN/);
  assert.match(workflow, /RETAIN_LEGACY_SQL.*== "true"/);
  assert.match(workflow, /AZURE_SQL_ADMIN_LOGIN is required only for explicitly retained/);
});
