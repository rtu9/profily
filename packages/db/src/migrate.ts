import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { disconnectDatabase, getDatabase } from "./database";

async function main(): Promise<void> {
  const database = getDatabase();
  const migrationsDirectory = join(dirname(fileURLToPath(import.meta.url)), "../migrations");
  await migrate(database.drizzle, { migrationsFolder: migrationsDirectory });
  console.log("Drizzle migrations applied successfully.");
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await disconnectDatabase();
  });
