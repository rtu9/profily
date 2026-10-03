import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "kysely";
import { disconnectDatabase, getDatabase } from "./database";

const MIGRATION_TABLE = "_ApplicationMigration";

async function main(): Promise<void> {
  const database = getDatabase();
  const migrationsDirectory = join(dirname(fileURLToPath(import.meta.url)), "../migrations");
  await sql
    .raw(
      `IF OBJECT_ID(N'${MIGRATION_TABLE}', N'U') IS NULL CREATE TABLE [${MIGRATION_TABLE}] ([id] NVARCHAR(255) NOT NULL PRIMARY KEY, [appliedAt] DATETIME2 NOT NULL);`,
    )
    .execute(database.raw);
  const applied = new Set(
    (
      await database.raw
        .selectFrom(MIGRATION_TABLE as never)
        .select("id" as never)
        .execute()
    ).map((row) => String((row as { id: string }).id)),
  );
  const migrationDirectories = (await readdir(migrationsDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  if (!migrationDirectories.length) throw new Error("database_migrations_missing");
  for (const id of migrationDirectories) {
    const file = join(migrationsDirectory, id, "migration.sql");
    if (applied.has(id)) continue;
    const contents = await readFile(file, "utf8");
    await database.$transaction(async (transaction) => {
      await sql.raw(contents).execute(transaction.raw);
      await transaction.raw
        .insertInto(MIGRATION_TABLE as never)
        .values({ id, appliedAt: new Date() } as never)
        .execute();
    });
  }
}

main().finally(async () => {
  await disconnectDatabase();
});
