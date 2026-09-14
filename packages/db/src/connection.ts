import { PrismaMssql } from "@prisma/adapter-mssql";
import { PrismaClient } from "./generated/prisma/client";

let client: PrismaClient | undefined;

export function getPrisma(): PrismaClient {
  if (client) return client;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required for the production database adapter");
  const adapter = new PrismaMssql(databaseUrl);
  client = new PrismaClient({ adapter });
  return client;
}

export async function disconnectPrisma(): Promise<void> {
  if (client) await client.$disconnect();
  client = undefined;
}
