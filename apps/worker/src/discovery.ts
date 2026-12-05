import { createHash, randomUUID } from "node:crypto";
import { getDatabase } from "@app/db";
import { canonicalizeJobUrl, normalizeSearchText } from "@app/domain";
import type { CapturedApplicationForm, JobFeedProvider, NormalizedFeedJob } from "@app/integrations";
import { z } from "zod";

const discoveryBatch = z.object({
  eventId: z.uuid(),
  portalId: z.string().trim().min(1),
  taxonomyVersion: z.string().trim().min(1).max(160),
  occupations: z.array(z.object({
    code: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(160),
    aliases: z.array(z.string().trim().min(1).max(160)).max(20),
  })).min(1).max(30),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(20),
  workMode: z.enum(["remote", "hybrid", "onsite"]).optional(),
  pageSize: z.number().int().min(1).max(100),
  pagesPerOccupation: z.number().int().min(1).max(5),
  maxResults: z.number().int().min(1).max(100),
});

function titleWords(title: string) {
  return " " + normalizeSearchText(title) + " ";
}

/** One bounded discovery event for a reviewed source. Writes no applications. */
export async function discoverJobBatch(provider: JobFeedProvider, input: z.input<typeof discoveryBatch>) {
  const batch = discoveryBatch.parse(input);
  if (new Set(batch.occupations.map((occupation) => occupation.code)).size !== batch.occupations.length)
    throw new Error("duplicate_occupation_codes");
  const pool = getDatabase().pool;
  const approvedPortalQuery = `SELECT base_url FROM portals
    WHERE id=$1 AND enabled AND status='active' AND policy_reviewed_at IS NOT NULL`;
  const approved = (await pool.query<{ base_url: string }>(approvedPortalQuery, [batch.portalId])).rows[0];
  if (!approved?.base_url) throw new Error("job_discovery_portal_unapproved");
  const target = new URL(approved.base_url);
  if (target.protocol !== "https:" || target.username || target.password)
    throw new Error("job_discovery_portal_invalid");
  const prior = await pool.query("SELECT 1 FROM discovery_cycles WHERE id=$1 AND portal_id=$2 AND status='completed'",
    [batch.eventId, batch.portalId]);
  if (prior.rowCount) return { duplicate: true, matches: 0 };

  const matches = new Map<string, {
    job: NormalizedFeedJob; codes: Set<string>; form?: CapturedApplicationForm | null;
  }>();
  const closed = new Set<string>();
  const truncated = new Set<string>();
  for (const occupation of batch.occupations) {
    const titles = [occupation.title, ...occupation.aliases].map(titleWords);
    let offset = 0;
    for (let page = 0; page < batch.pagesPerOccupation; page++) {
      const results = await provider.search({
        q: occupation.title, countries: batch.countries,
        ...(batch.workMode ? { workMode: batch.workMode } : {}),
        offset, limit: batch.pageSize,
      });
      if (results.offset !== offset || results.jobs.length > batch.pageSize)
        throw new Error("job_discovery_pagination_invalid");
      for (const job of results.jobs) {
        const url = new URL(job.applicationUrl);
        if (url.origin !== target.origin || url.username || url.password) continue;
        const canonical = canonicalizeJobUrl(url.href);
        if (job.closedAt) {
          closed.add(canonical);
          matches.delete(canonical);
          continue;
        }
        if (
          closed.has(canonical) ||
          !job.countries.some((country) => batch.countries.includes(country)) ||
          (batch.workMode && job.workMode !== batch.workMode) ||
          !titles.some((title) => title !== "  " && titleWords(job.title).includes(title))
        ) continue;
        const match = matches.get(canonical);
        if (match) match.codes.add(occupation.code);
        else if (matches.size < batch.maxResults)
          matches.set(canonical, { job, codes: new Set([occupation.code]) });
        else truncated.add(occupation.code);
      }
      offset += results.jobs.length;
      if (!results.jobs.length || offset >= results.total) break;
      if (page === batch.pagesPerOccupation - 1) truncated.add(occupation.code);
    }
  }
  for (const match of matches.values()) {
    match.form = await provider.getCapturedApplicationForm(match.job.providerJobId);
  }
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const verified = await db.query<{ base_url: string }>(approvedPortalQuery + " FOR UPDATE", [batch.portalId]);
    if (verified.rows[0]?.base_url !== approved.base_url) throw new Error("job_discovery_portal_changed");
    const cycle = await db.query(
      `INSERT INTO discovery_cycles(id,portal_id,status,completed_at,stats_text)
       VALUES ($1,$2,'completed',now(),$3) ON CONFLICT (id) DO NOTHING`,
      [batch.eventId, batch.portalId, JSON.stringify({
        provider: provider.id, taxonomyVersion: batch.taxonomyVersion,
        occupations: batch.occupations.map(({ code }) => code),
        truncated: [...truncated], matches: matches.size,
      })],
    );
    if (!cycle.rowCount) {
      const conflict = await db.query<{ portal_id: string; status: string }>(
        "SELECT portal_id,status FROM discovery_cycles WHERE id=$1", [batch.eventId],
      );
      if (conflict.rows[0]?.portal_id !== batch.portalId || conflict.rows[0]?.status !== "completed")
        throw new Error("job_discovery_event_conflict");
      await db.query("COMMIT");
      return { duplicate: true, matches: 0 };
    }
    if (closed.size) {
      await db.query(
        `UPDATE job_snapshots SET active=false,lost_at=now(),updated_at=now()
         WHERE portal_id=$1 AND active AND canonical_url=ANY($2::text[])`,
        [batch.portalId, [...closed]],
      );
    }
    for (const [url, { job, codes, form }] of matches) {
      const key = createHash("sha256").update(url).digest("hex");
      const provenance = JSON.stringify({
        provider: provider.id, occupationCodes: [...codes], taxonomyVersion: batch.taxonomyVersion,
        capturedForm: form,
      });
      const updated = await db.query(
        `UPDATE job_snapshots SET title=$4,employer_name=$5,description_text=$6,location=$7,
         remote_policy=$8,raw_payload_text=$9,url=$10,active=true,lost_at=NULL,last_seen_at=now(),updated_at=now()
         WHERE portal_id=$1 AND fingerprint=$2 AND canonical_url=$3`,
        [batch.portalId, key, url, job.title, job.company, job.descriptionText, job.locationText,
          job.workMode, provenance, job.applicationUrl],
      );
      if (updated.rowCount) continue;
      await db.query(
        `INSERT INTO job_snapshots(id,cycle_id,portal_id,fingerprint,canonical_url,external_id,
          title,employer_name,description_text,location,remote_policy,raw_payload_text,url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [randomUUID(), batch.eventId, batch.portalId, key, url, job.providerJobId, job.title,
          job.company, job.descriptionText, job.locationText, job.workMode, provenance, job.applicationUrl],
      );
    }
    await db.query("COMMIT");
    return { duplicate: false, matches: matches.size };
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}
