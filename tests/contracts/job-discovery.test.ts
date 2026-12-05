import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import test from "node:test";
import { disconnectDatabase, getDatabase } from "@app/db";
import { FreeHireJobFeedProvider } from "@app/integrations";
import { discoverJobBatch } from "../../apps/worker/src/discovery.js";
import { requireLocalPostgresConnection } from "../../scripts/deployment-validation.js";

test("bounded occupation discovery filters, inspects forms and persists a deduplicated event", async (t) => {
  assert.equal(process.env.APP_MODE, "test");
  requireLocalPostgresConnection(process.env.DATABASE_URL ?? "");
  t.after(disconnectDatabase);
  const occupations = [
    { code: "nursing", title: "Registered nurse", aliases: ["Staff nurse"] },
    { code: "software", title: "Software engineer", aliases: ["Software developer"] },
    { code: "product", title: "Product manager", aliases: [] },
    { code: "carpentry", title: "Carpenter", aliases: [] },
  ];
  const portalOrigin = "https://fixture-portal.example.test";
  const searched: string[] = [];
  let formReads = 0;
  let closeCarpentry = false;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    res.setHeader("content-type", "application/json");
    if (url.pathname === "/agent/jobs/search") {
      const title = url.searchParams.get("q");
      const occupation = occupations.find((item) => item.title === title);
      if (!occupation) { res.writeHead(400).end(); return; }
      searched.push(occupation.code);
      const job = {
        public_slug: occupation.code,
        title: occupation.aliases[0] ?? occupation.title, company: "Fixture team",
        url: portalOrigin + "/jobs/" + occupation.code, countries: ["IN"], work_mode: "onsite",
      };
      res.end(JSON.stringify({
        data: [
          closeCarpentry && occupation.code === "carpentry" ? { ...job, closed_at: "2026-12-05" } : job,
          { ...job, url: job.url + "?utm_source=duplicate" },
          { ...job, url: job.url + "-closed", closed_at: "2026-12-01" },
          { ...job, url: job.url + "-remote", work_mode: "remote" },
          { ...job, url: job.url + "-abroad", countries: ["GB"] },
          { ...job, url: "https://unreviewed.example.test/role" },
        ],
        meta: { total: 6, limit: 10, offset: 0, ignored_params: ["work_mode", "countries"] },
      }));
    } else if (/^\/jobs\/[^/]+\/apply-form$/.test(url.pathname)) {
      formReads++;
      res.end(JSON.stringify({ data: { basics: ["email", "name"], questions: [
        { required: true, text: "Relevant qualifications?" },
      ] } }));
    } else { res.writeHead(404).end(); }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const local = server.address();
  assert.ok(local && typeof local !== "string");
  const provider = new FreeHireJobFeedProvider("http://127.0.0.1:" + local.port, 1500);
  const portalId = randomUUID();
  const pool = getDatabase().pool;
  const batch = {
    portalId, eventId: randomUUID(), taxonomyVersion: "isolated-test-catalogue",
    occupations, countries: ["IN"], workMode: "onsite" as const,
    pagesPerOccupation: 1, pageSize: 10, maxResults: 10,
  };
  await pool.query("INSERT INTO portals(id,base_url) VALUES ($1,$2)", [portalId, portalOrigin]);
  await assert.rejects(discoverJobBatch(provider, batch), /portal_unapproved/);
  assert.equal(searched.length, 0);
  await pool.query("UPDATE portals SET policy_reviewed_at=now() WHERE id=$1", [portalId]);
  assert.deepEqual(await discoverJobBatch(provider, batch), { duplicate: false, matches: 4 });
  assert.deepEqual(searched, occupations.map(({ code }) => code));
  assert.equal(formReads, 4);
  assert.deepEqual(await discoverJobBatch(provider, batch), { duplicate: true, matches: 0 });
  assert.equal(searched.length, 4);
  await discoverJobBatch(provider, { ...batch, eventId: randomUUID() });
  const snapshots = await pool.query("SELECT canonical_url,raw_payload_text FROM job_snapshots WHERE portal_id=$1", [portalId]);
  assert.equal(snapshots.rows.length, 4);
  for (const row of snapshots.rows) {
    const provenance = JSON.parse(row.raw_payload_text);
    assert.equal(provenance.taxonomyVersion, batch.taxonomyVersion);
    assert.equal(provenance.capturedForm.questions[0].required, true);
    assert.equal(row.canonical_url, portalOrigin + "/jobs/" + provenance.occupationCodes[0]);
  }
  closeCarpentry = true;
  assert.deepEqual(await discoverJobBatch(provider, { ...batch, eventId: randomUUID() }),
    { duplicate: false, matches: 3 });
  const closed = await pool.query(
    "SELECT active FROM job_snapshots WHERE portal_id=$1 AND canonical_url=$2",
    [portalId, portalOrigin + "/jobs/carpentry"],
  );
  assert.equal(closed.rows[0]?.active, false);
});
