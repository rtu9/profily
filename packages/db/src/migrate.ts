import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { verifiedPostgresConnection } from "./runtime-role";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL_required");
  const pool = new pg.Pool(
    (process.env.APP_MODE || process.env.NODE_ENV) === "production"
      ? verifiedPostgresConnection(connectionString)
      : { connectionString },
  );
  try {
    const migrationsDirectory = join(dirname(fileURLToPath(import.meta.url)), "../migrations");
    await migrate(drizzle(pool), { migrationsFolder: migrationsDirectory });
    console.log("Drizzle migrations applied successfully.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const code = error instanceof Error && "code" in error ? error.code : null;
  console.error("PostgreSQL migration failed", typeof code === "string" ? code : "");
  process.exitCode = 1;
});
