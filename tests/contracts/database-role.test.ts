import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import pg from "pg";
import {
  assertApplicationDatabaseRole,
  verifiedPostgresConnection,
} from "../../packages/db/src/runtime-role.js";
import { requireLocalPostgresConnection } from "../../scripts/deployment-validation.js";

test("production PostgreSQL requires authenticated TLS and refuses connection overrides", () => {
  const raw = "postgresql://app:fixture@database.example.test/app";
  assert.deepEqual(verifiedPostgresConnection(raw + "?sslmode=verify-full").ssl, {
    rejectUnauthorized: true,
  });
  for (const query of [
    "",
    "?sslmode=require",
    "?sslmode=verify-full&ssl=false",
    "?sslmode=verify-full&host=other.example.test",
    "?sslmode=verify-full&sslmode=disable",
  ]) {
    assert.throws(() => verifiedPostgresConnection(raw + query), /invalid_production_postgres/);
  }
});

test("PostgreSQL accepts a limited app login and rejects the migration and bypass roles", async () => {
  const raw = process.env.DATABASE_URL;
  assert.equal(process.env.APP_MODE, "test");
  assert.ok(raw);
  requireLocalPostgresConnection(raw);

  const owner = new pg.Pool({ connectionString: raw, allowExitOnIdle: true });
  const appUser = "fixture_role_" + randomBytes(6).toString("hex");
  const password = randomBytes(24).toString("hex");
  const uri = new URL(raw);
  uri.username = appUser;
  uri.password = password;
  const client = new pg.Pool({ connectionString: uri.href, allowExitOnIdle: true });
  try {
    await assert.rejects(assertApplicationDatabaseRole(owner), /unsafe_application_database_role/);
    await owner.query(
      `CREATE ROLE ${appUser} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}'`,
    );
    await owner.query(`GRANT USAGE ON SCHEMA public TO ${appUser}`);
    await owner.query(`GRANT SELECT ON public.identities TO ${appUser}`);
    await assertApplicationDatabaseRole(client);
    await client.query("SELECT id FROM public.identities LIMIT 0");
    await assert.rejects(client.query("CREATE TABLE public.fixture_role_check (id integer)"), {
      code: "42501",
    });
    await owner.query(`ALTER ROLE ${appUser} BYPASSRLS`);
    await assert.rejects(assertApplicationDatabaseRole(client), /unsafe_application_database_role/);
  } finally {
    await client.end();
    try {
      await owner.query(`DROP OWNED BY ${appUser}`);
      await owner.query(`DROP ROLE ${appUser}`);
    } finally {
      await owner.end();
    }
  }
});
