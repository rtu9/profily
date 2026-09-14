"use client";

import { PGlite } from "@electric-sql/pglite";
import { branding } from "./branding";

let dbPromise: Promise<PGlite> | null = null;

export type DemoPlan = {
  id: string;
  audience: "candidate" | "recruiter";
  display_name: string;
  description: string;
  state: "enabled" | "coming_soon";
  billing_mode: "free" | "recurring" | "one_time";
  amount_minor: number;
  currency: string;
  interval_unit: "Day" | "Week" | "Month" | "Year" | null;
  interval_count: number | null;
  trial_days: number;
};

export function demoDb(): Promise<PGlite> {
  if (!dbPromise)
    dbPromise = (async () => {
      const db = new PGlite(`idb://${branding.slug}-demo`);
      await db.exec(`
      CREATE TABLE IF NOT EXISTS candidate (id TEXT PRIMARY KEY, name TEXT NOT NULL, title TEXT NOT NULL, location TEXT NOT NULL, skills TEXT NOT NULL, verified BOOLEAN NOT NULL, last_contacted TEXT);
      CREATE TABLE IF NOT EXISTS application (id TEXT PRIMARY KEY, company TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, applied_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS commercial_plan (
        id TEXT PRIMARY KEY,
        audience TEXT NOT NULL,
        display_name TEXT NOT NULL,
        description TEXT NOT NULL,
        state TEXT NOT NULL,
        billing_mode TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL,
        interval_unit TEXT,
        interval_count INTEGER,
        trial_days INTEGER NOT NULL
      );
    `);
      const rows = await db.query<{ n: number }>("SELECT COUNT(*)::int AS n FROM candidate");
      if ((rows.rows[0]?.n ?? 0) === 0) {
        await db.query(
          "INSERT INTO candidate VALUES ($1,$2,$3,$4,$5,$6,$7),($8,$9,$10,$11,$12,$13,$14),($15,$16,$17,$18,$19,$20,$21)",
          [
            "c1",
            "Aditi Rao",
            "Frontend Engineer",
            "Bengaluru",
            "TypeScript, React, Next.js",
            true,
            null,
            "c2",
            "Kabir Shah",
            "Backend Engineer",
            "Pune",
            "TypeScript, Node.js, SQL",
            false,
            null,
            "c3",
            "Meera Sen",
            "Full-stack Engineer",
            "Remote",
            "React, TypeScript, PostgreSQL",
            true,
            "2026-08-25",
          ],
        );
        await db.query("INSERT INTO application VALUES ($1,$2,$3,$4,$5),($6,$7,$8,$9,$10)", [
          "a1",
          "Acme",
          "Software Engineer",
          "submitted",
          "2026-09-01",
          "a2",
          "Globex",
          "Frontend Engineer",
          "blocked_captcha",
          "2026-09-03",
        ]);
      }
      const planRows = await db.query<{ n: number }>(
        "SELECT COUNT(*)::int AS n FROM commercial_plan",
      );
      if ((planRows.rows[0]?.n ?? 0) === 0) {
        await db.query(
          "INSERT INTO commercial_plan VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11),($12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22),($23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33)",
          [
            "demo-candidate-free",
            "candidate",
            "Starter",
            "Shared application queue with fairness scheduling.",
            "enabled",
            "free",
            0,
            "USD",
            null,
            null,
            0,
            "demo-candidate-plus",
            "candidate",
            "Individual Queue",
            "Independent queue and profile-specific subjective answers.",
            "enabled",
            "recurring",
            900,
            "USD",
            "Month",
            1,
            7,
            "demo-recruiter",
            "recruiter",
            "Recruiter Access",
            "Search and contact access configured by the owner.",
            "coming_soon",
            "recurring",
            1900,
            "USD",
            "Month",
            1,
            0,
          ],
        );
      }
      return db;
    })();
  return dbPromise;
}
