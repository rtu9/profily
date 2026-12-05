import { getDatabase } from "@app/db";
import { getEnv } from "@app/shared";
import { executeApplication } from "./executor";
import type { ApplicationPayload } from "./types";

export async function executeDurably(
  payload: ApplicationPayload,
  terminalOnFailure: boolean,
  testBrowserPath?: string,
  testReadEmailCode?: (signal: AbortSignal) => Promise<string>,
) {
  if ((testBrowserPath || testReadEmailCode) && process.env.APP_MODE !== "test")
    throw new Error("test_portal_dependencies_unavailable");
  const approved = new URL(getEnv("APPLICATION_PORTAL_ORIGIN"));
  if (
    approved.href !== approved.origin + "/" ||
    (approved.protocol !== "https:" &&
      !(
        process.env.APP_MODE === "test" &&
        approved.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(approved.hostname)
      ))
  )
    throw new Error("application_portal_origin_invalid");

  const pool = getDatabase().pool;
  const existing = await pool.query(
    `SELECT 1 FROM application_queue_items q
     JOIN candidate_profiles c ON c.id=q.candidate_id AND c.auto_apply_enabled
     JOIN job_snapshots j ON j.id=q.job_snapshot_id AND j.active
     JOIN portals p ON p.id=j.portal_id AND p.enabled AND p.status='active'
     JOIN application_ledger l ON l.candidate_id=q.candidate_id
       AND l.job_snapshot_id=q.job_snapshot_id
     WHERE q.id=$1 AND l.idempotency_key=$2
       AND p.base_url IN ($3,$4)
       AND q.status IN ('queued','retry_wait') LIMIT 1`,
    [payload.queueItemId, payload.idempotencyKey, approved.origin, approved.href],
  );
  if (!existing.rowCount) return null;

  let checkpoint: string | null = null;
  const result = await executeApplication(payload, {
    approvedOrigin: approved.origin,
    ...(testBrowserPath ? { executablePath: testBrowserPath } : {}),
    ...(testReadEmailCode ? { readEmailCode: testReadEmailCode } : {}),
    beforeWrite: async (step, first) => {
      const next = `portal_${step}_pending`;
      const claim = await pool.query(
        `UPDATE application_queue_items q SET status=$3
         WHERE q.id=$1
           AND (CASE WHEN $4::text IS NULL THEN q.status IN ('queued','retry_wait')
                     ELSE q.status=$4 END)
           AND EXISTS (SELECT 1 FROM application_ledger l
             JOIN candidate_profiles c ON c.id=l.candidate_id AND c.auto_apply_enabled
             JOIN job_snapshots j ON j.id=l.job_snapshot_id AND j.active
             JOIN portals p ON p.id=j.portal_id AND p.enabled AND p.status='active'
             WHERE l.candidate_id=q.candidate_id AND l.job_snapshot_id=q.job_snapshot_id
               AND l.idempotency_key=$2
               AND p.base_url IN ($5,$6)
               AND l.status NOT IN ('submitted','uncertain'))
         RETURNING q.id`,
        [
          payload.queueItemId,
          payload.idempotencyKey,
          next,
          first ? null : checkpoint,
          approved.origin,
          approved.href,
        ],
      );
      if (claim.rowCount === 1) checkpoint = next;
      return claim.rowCount === 1;
    },
  });
  if (result.status === "uncertain" && !checkpoint) return null;
  const status =
    result.status === "failed_transient"
      ? terminalOnFailure
        ? "failed_terminal"
        : "retry_wait"
      : result.status;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const saved = await client.query<{ candidate_id: string; job_snapshot_id: string }>(
      `UPDATE application_queue_items SET status=$2
       WHERE id=$1 AND (CASE WHEN $3::text IS NULL THEN status IN ('queued','retry_wait')
                             ELSE status=$3 END)
       RETURNING candidate_id,job_snapshot_id`,
      [payload.queueItemId, status, checkpoint],
    );
    if (saved.rows[0]) {
      const row = saved.rows[0];
      await client.query(
        `UPDATE application_ledger SET status=$4, attempted_at=now(),
           submitted_at=CASE WHEN $4='submitted' THEN now() ELSE submitted_at END
         WHERE candidate_id=$1 AND job_snapshot_id=$2 AND idempotency_key=$3`,
        [row.candidate_id, row.job_snapshot_id, payload.idempotencyKey, status],
      );
    }
    await client.query("COMMIT");
    return saved.rowCount === 1 ? result : null;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
