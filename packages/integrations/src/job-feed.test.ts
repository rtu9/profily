import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { FreeHireJobFeedProvider } from "./job-feed.js";

test("job discovery reads bounded local feed and captured form without following redirects", async (t) => {
  const originalMode = process.env.APP_MODE;
  process.env.APP_MODE = "test";
  t.after(() => {
    if (originalMode === undefined) delete process.env.APP_MODE;
    else process.env.APP_MODE = originalMode;
  });
  const paths: string[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    paths.push(url.pathname);
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/agent/jobs/search") {
      if (url.searchParams.get("q") === "oversized") {
        res.end(" ".repeat(4 * 1024 * 1024 + 1));
        return;
      }
      assert.equal(url.searchParams.get("limit"), "10");
      assert.equal(url.searchParams.get("countries"), "IN");
      res.end(
        JSON.stringify({
          data: [
            {
              public_slug: "fixture-role",
              title: "Fixture engineer",
              company: "Fixture team",
              url: "https://jobs.example.test/fixture-role",
            },
          ],
          meta: { total: 1, limit: 10, offset: 0, ignored_params: ["work_mode"] },
        }),
      );
      return;
    }
    if (url.pathname === "/jobs/fixture-role/apply-form") {
      res.end(
        JSON.stringify({
          data: {
            basics: ["email", "name"],
            questions: [{ text: "Relevant experience?", required: true }],
          },
        }),
      );
      return;
    }
    if (url.pathname === "/jobs/redirect/apply-form") {
      res.writeHead(302, { location: "/outside" }).end();
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const provider = new FreeHireJobFeedProvider("http://127.0.0.1:" + address.port, 1500);
  const page = await provider.search({ limit: 10, countries: ["IN"], workMode: "remote" });
  assert.equal(page.jobs[0]?.providerJobId, "fixture-role");
  assert.equal(page.jobs[0]?.applicationUrl, "https://jobs.example.test/fixture-role");
  assert.deepEqual(page.ignoredParams, ["work_mode"]);
  assert.deepEqual(await provider.getCapturedApplicationForm("fixture-role"), {
    provider: null,
    basics: ["email", "name"],
    questions: [{ text: "Relevant experience?", required: true }],
  });
  assert.equal(await provider.getCapturedApplicationForm("missing"), null);
  await assert.rejects(provider.getCapturedApplicationForm("redirect"));
  assert.ok(!paths.includes("/outside"));
  await assert.rejects(provider.search({ q: "oversized" }), /job_feed_response_too_large/);
  await assert.rejects(provider.search({ limit: 101 }));
});
