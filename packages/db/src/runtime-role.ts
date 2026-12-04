import type { PoolClient, PoolConfig } from "pg";

export function verifiedPostgresConnection(connectionString: string): PoolConfig {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("invalid_production_postgres_connection");
  }
  const supportedParameters = new Set(["sslmode", "channel_binding", "application_name"]);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.pathname.length < 2 ||
    url.hash ||
    url.searchParams.getAll("sslmode").join() !== "verify-full" ||
    [...url.searchParams.keys()].some((key) => !supportedParameters.has(key))
  )
    throw new Error("invalid_production_postgres_connection");

  url.searchParams.delete("sslmode");
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true } };
}

export async function assertApplicationDatabaseRole(client: Pick<PoolClient, "query">) {
  const result = await client.query<{ safe: boolean }>(`
    SELECT NOT EXISTS (
      SELECT 1 FROM pg_roles
      WHERE (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)
        AND (rolname IN (current_user, session_user) OR pg_has_role(oid, 'MEMBER'))
    )
    AND NOT has_schema_privilege(current_user, 'public', 'CREATE')
    AND NOT EXISTS (
      SELECT 1 FROM pg_class AS c
      JOIN pg_namespace AS n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p')
        AND pg_has_role(c.relowner, 'MEMBER')
    ) AS safe
  `);
  if (result.rows[0]?.safe !== true) throw new Error("unsafe_application_database_role");
}
