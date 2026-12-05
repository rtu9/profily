import assert from "node:assert/strict";
import test from "node:test";
import worker from "../../infra/cloudflare/worker.ts";

test("Cloudflare edge serves assets and forwards the same-origin API without caching or following redirects", async (t) => {
  const env = {
    PROFILY_API_ORIGIN: "https://backend.example.test",
    ASSETS: { fetch: async () => new Response("built asset") },
  };
  const origin = "https://app.example.test";
  const asset = await worker.fetch(new Request(origin + "/"), env);
  assert.equal(await asset.text(), "built asset");
  assert.match(asset.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  assert.equal((await worker.fetch(new Request(origin + "/api/health"), {})).status, 503);
  assert.equal((await worker.fetch(new Request(origin + "/api/health"), {
    PROFILY_API_ORIGIN: origin,
  })).status, 503);

  t.mock.method(globalThis, "fetch", async (request: Request, init?: RequestInit) => {
    assert.equal(init?.redirect, "manual");
    assert.equal(request.url, "https://backend.example.test/api/auth/callback/google?fixture=1");
    assert.equal(request.headers.get("x-forwarded-host"), null);
    assert.equal(request.headers.get("cookie"), "session=fixture");
    const headers = new Headers({ location: origin + "/workspace/" });
    headers.append("set-cookie", "session=fixture; Secure");
    headers.append("set-cookie", "state=; Max-Age=0");
    return new Response(null, { status: 302, headers });
  });
  const response = await worker.fetch(new Request(origin + "/api/auth/callback/google?fixture=1", {
    headers: { "x-forwarded-host": "untrusted.example.test", cookie: "session=fixture" },
  }), env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.getSetCookie().length, 2);
});

test("Cloudflare Cron wakes the dispatcher and drains only a bounded set of research jobs", async (t) => {
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL, init?: RequestInit) => {
    assert.equal(input.origin, "https://backend.example.test");
    assert.equal(init?.method, "POST");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer local-fixture");
    paths.push(input.pathname);
    return Response.json({ ok: true, data: paths.length === 1
      ? { emergencyStop: false, dispatchedCount: 0 }
      : { success: true } });
  });
  t.mock.method(console, "log", () => {});
  await worker.scheduled({}, {
    PROFILY_API_ORIGIN: "https://backend.example.test",
    OUTREACH_SCHEDULER_SECRET: "local-fixture",
    OUTREACH_SCHEDULER_TIMEOUT_MS: "1000",
    OUTREACH_SCHEDULER_MAX_MESSAGES: "2",
  });
  assert.deepEqual(paths, [
    "/api/internal/outreach/dispatcher/tick",
    "/api/internal/outreach/worker/process-next",
    "/api/internal/outreach/worker/process-next",
  ]);
});
