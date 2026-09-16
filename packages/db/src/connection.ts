import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaMssql } from "@prisma/adapter-mssql";
import { PrismaClient } from "./generated/prisma/client";

let client: PrismaClient | undefined;

function loadEnv() {
  if (process.env.DATABASE_URL) return;
  const paths = [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
    resolve(__dirname, "../../.env"),
    resolve(__dirname, "../../../.env"),
  ];
  for (const p of paths) {
    if (existsSync(p)) {
      for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eq = trimmed.indexOf("=");
        if (eq <= 0) continue;
        const k = trimmed.slice(0, eq).trim();
        let v = trimmed.slice(eq + 1).trim();
        if (
          (v.startsWith('"') && v.endsWith('"')) ||
          (v.startsWith("\x27") && v.endsWith("\x27"))
        ) {
          v = v.slice(1, -1);
        }
        if (process.env[k] === undefined) process.env[k] = v;
      }
      if (process.env.DATABASE_URL) return;
    }
  }
}

export function getPrisma(): PrismaClient {
  if (client) return client;
  loadEnv();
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
