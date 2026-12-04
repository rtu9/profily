import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { getDatabase, IdentityRepository } from "@app/db";
import { executeDurably } from "../../apps/worker/src/durable.js";
import type { ApplicationPayload } from "../../apps/worker/src/types.js";

test("controlled portal registers, confirms and applies with a durable no-replay checkpoint", async (t) => {
  const recorded: { path: string; values: Record<string, string> }[] = [];
  const server = createServer(async (req, res) => {
    res.setHeader("content-type", "text/html");
    if (req.method === "GET" && req.url === "/") {
      res.end(
        '<form method="post" action="/register"><input id="email" name="email"><button>Register</button></form>',
      );
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(404).end("missing");
      return;
    }
    let body = "";
    for await (const chunk of req) body += String(chunk);
    recorded.push({ path: req.url ?? "", values: Object.fromEntries(new URLSearchParams(body)) });
    if (req.url === "/register") {
      res.end(
        '<form method="post" action="/confirm"><input id="code" name="code"><button>Verify email</button></form>',
      );
    } else if (req.url === "/confirm") {
      res.end(
        '<form method="post" action="/apply"><input id="candidate" name="candidate"><button>Apply</button></form>',
      );
    } else if (req.url === "/apply") {
      res.end('<p id="receipt">Received by the fixture</p>');
    } else res.writeHead(404).end("missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  const previous = process.env.APPLICATION_PORTAL_ORIGIN;
  process.env.APPLICATION_PORTAL_ORIGIN = origin;
  t.after(() => {
    if (previous === undefined) delete process.env.APPLICATION_PORTAL_ORIGIN;
    else process.env.APPLICATION_PORTAL_ORIGIN = previous;
  });

  const suffix = randomUUID();
  const email = suffix + "@example.test";
  const candidate = await new IdentityRepository().upsertGoogleIdentity({
    googleSubject: "portal-test-" + suffix,
    email,
  });
  const pool = getDatabase().pool;
  const portalId = randomUUID();
  await pool.query("INSERT INTO portals(id,base_url) VALUES ($1,$2)", [portalId, origin]);
  const candidateId = randomUUID();
  await pool.query(
    "INSERT INTO candidate_profiles(id,identity_id,auto_apply_enabled) VALUES ($1,$2,true)",
    [candidateId, candidate.id],
  );
  async function job(expectedReceipt: string): Promise<ApplicationPayload> {
    const jobId = randomUUID();
    const queueId = randomUUID();
    const key = randomUUID();
    await pool.query(
      "INSERT INTO job_snapshots(id,title,portal_id) VALUES ($1,'Fixture role',$2)",
      [jobId, portalId],
    );
    await pool.query(
      "INSERT INTO application_queue_items(id,candidate_id,job_snapshot_id) VALUES ($1,$2,$3)",
      [queueId, candidateId, jobId],
    );
    await pool.query(
      "INSERT INTO application_ledger(id,candidate_id,job_snapshot_id,idempotency_key,status) VALUES ($1,$2,$3,$4,'queued')",
      [randomUUID(), candidateId, jobId, key],
    );
    return {
      queueItemId: queueId,
      idempotencyKey: key,
      deadlineMs: 10000,
      startUrl: origin,
      captchaEnabled: false,
      values: { email, code: "TEST42", name: "Fixture Candidate" },
      steps: [
        { kind: "fill", selector: "#email", valueKey: "email" },
        { kind: "register", selector: "button" },
        { kind: "fill", selector: "#code", valueKey: "code" },
        { kind: "confirm", selector: "button" },
        { kind: "fill", selector: "#candidate", valueKey: "name" },
        { kind: "submit", selector: "button" },
        { kind: "assertText", selector: "#receipt", contains: expectedReceipt },
      ],
    };
  }
  const browser = process.env.PORTAL_TEST_CHROMIUM_PATH;
  const accepted = await job("Received by the fixture");
  assert.deepEqual(await executeDurably(accepted, false, browser), { status: "submitted" });
  const uncertain = await job("Different receipt");
  assert.equal((await executeDurably(uncertain, false, browser))?.status, "uncertain");
  assert.equal(await executeDurably(uncertain, false, browser), null);
  const ledger = await pool.query(
    "SELECT status FROM application_ledger WHERE idempotency_key=$1",
    [uncertain.idempotencyKey],
  );
  assert.equal(ledger.rows[0]?.status, "uncertain");
  assert.deepEqual(
    recorded,
    Array.from({ length: 2 }, () => [
      { path: "/register", values: { email } },
      { path: "/confirm", values: { code: "TEST42" } },
      { path: "/apply", values: { candidate: "Fixture Candidate" } },
    ]).flat(),
  );
});
