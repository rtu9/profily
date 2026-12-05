import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { getDatabase, IdentityRepository } from "@app/db";
import { createServer as createEmulator } from "@emulators/core";
import { getGoogleStore, googlePlugin, seedFromConfig } from "@emulators/google";
import { executeDurably } from "../../apps/worker/src/durable.js";
import type { ApplicationPayload } from "../../apps/worker/src/types.js";
import { requireLocalPostgresConnection } from "../../scripts/deployment-validation.js";

test("controlled portal registers, confirms and applies with a durable no-replay checkpoint", async (t) => {
  assert.equal(process.env.APP_MODE, "test");
  requireLocalPostgresConnection(process.env.DATABASE_URL ?? "");
  const suffix = randomUUID();
  const email = suffix + "@example.test";
  const mailbox = createEmulator(googlePlugin, { baseUrl: "http://127.0.0.1" });
  seedFromConfig(mailbox.store, mailbox.baseUrl, {
    strict_scopes: true, users: [{ email }, { email: "registrar@example.test" }],
  });
  const inbox = getGoogleStore(mailbox.store).messages;
  const issued: string[] = [];
  const read: string[] = [];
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
    const values = Object.fromEntries(new URLSearchParams(body));
    recorded.push({ path: req.url ?? "", values });
    if (req.url === "/register") {
      if (values.email !== email) { res.writeHead(422).end(); return; }
      const code = String(randomInt(100000, 1000000));
      issued.push(code);
      seedFromConfig(mailbox.store, mailbox.baseUrl, { messages: [{
        id: randomUUID(), user_email: email, to: email, from: "registrar@example.test",
        subject: "Confirm your controlled portal account", body_text: code,
        label_ids: ["INBOX", "UNREAD"],
      }] });
      res.end(
        '<form method="post" action="/confirm"><input id="code" name="code"><button>Verify email</button></form>',
      );
    } else if (req.url === "/confirm") {
      if (values.code !== issued.at(-1)) { res.writeHead(422).end(); return; }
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
      values: { email, name: "Fixture Candidate" },
      steps: [
        { kind: "fill", selector: "#email", valueKey: "email" },
        { kind: "register", selector: "button" },
        { kind: "emailCode", selector: "#code" },
        { kind: "confirm", selector: "button" },
        { kind: "fill", selector: "#candidate", valueKey: "name" },
        { kind: "submit", selector: "button" },
        { kind: "assertText", selector: "#receipt", contains: expectedReceipt },
      ],
    };
  }
  const browser = process.env.PORTAL_TEST_CHROMIUM_PATH;
  const readEmailCode = async (signal: AbortSignal) => {
    signal.throwIfAborted();
    const unread = inbox.all().find((message) =>
      message.user_email === email && message.from === "registrar@example.test" &&
      message.subject === "Confirm your controlled portal account" &&
      message.label_ids.includes("INBOX") && !read.includes(message.gmail_id),
    );
    if (!unread?.body_text) throw new Error("fixture_confirmation_missing");
    read.push(unread.gmail_id);
    return unread.body_text;
  };
  const unavailable = await job("Received by the fixture");
  assert.equal((await executeDurably(unavailable, false, browser))?.status, "portal_changed");
  assert.equal(recorded.length, 0);
  const accepted = await job("Received by the fixture");
  assert.deepEqual(await executeDurably(accepted, false, browser, readEmailCode), { status: "submitted" });
  const uncertain = await job("Different receipt");
  assert.equal((await executeDurably(uncertain, false, browser, readEmailCode))?.status, "uncertain");
  assert.equal(await executeDurably(uncertain, false, browser, readEmailCode), null);
  const ledger = await pool.query(
    "SELECT status FROM application_ledger WHERE idempotency_key=$1",
    [uncertain.idempotencyKey],
  );
  assert.equal(ledger.rows[0]?.status, "uncertain");
  assert.deepEqual(
    recorded,
    issued.map((code) => [
      { path: "/register", values: { email } },
      { path: "/confirm", values: { code } },
      { path: "/apply", values: { candidate: "Fixture Candidate" } },
    ]).flat(),
  );
});
