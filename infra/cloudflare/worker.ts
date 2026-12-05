import sitePolicy from "../../apps/web/public/staticwebapp.config.json" with { type: "json" };
import { runOutreachCycle } from "../../scripts/outreach-cycle.ts";

type EdgeEnvironment = {
  PROFILY_API_ORIGIN?: string;
  OUTREACH_SCHEDULER_SECRET?: string;
  OUTREACH_SCHEDULER_TIMEOUT_MS?: string;
  OUTREACH_SCHEDULER_MAX_MESSAGES?: string;
  ASSETS?: { fetch(request: Request): Promise<Response> };
};

function apiError(status: number, code: string) {
  return Response.json({ ok: false, error: { code } }, {
    status, headers: { "cache-control": "no-store" },
  });
}

function upstreamFor(value: string | undefined, incoming?: URL) {
  if (!value) return null;
  let upstream;
  try {
    upstream = new URL(value);
  } catch {
    return null;
  }
  if (
    upstream.protocol !== "https:" || upstream.username || upstream.password ||
    upstream.pathname !== "/" || upstream.search || upstream.hash ||
    upstream.host === incoming?.host
  ) return null;
  if (incoming) {
    upstream.pathname = incoming.pathname;
    upstream.search = incoming.search;
  }
  return upstream;
}

export default {
  async scheduled(_event: unknown, env: EdgeEnvironment) {
    const api = upstreamFor(env.PROFILY_API_ORIGIN);
    if (!api) throw new Error("api_origin_unconfigured");
    const result = await runOutreachCycle({
      OUTREACH_SCHEDULER_ORIGIN: api.origin,
      OUTREACH_SCHEDULER_SECRET: env.OUTREACH_SCHEDULER_SECRET,
      OUTREACH_SCHEDULER_TIMEOUT_MS: env.OUTREACH_SCHEDULER_TIMEOUT_MS,
      OUTREACH_SCHEDULER_MAX_MESSAGES: env.OUTREACH_SCHEDULER_MAX_MESSAGES,
    });
    console.log(JSON.stringify(result));
  },

  async fetch(request: Request, env: EdgeEnvironment) {
    const incoming = new URL(request.url);
    if (incoming.pathname === "/staticwebapp.config.json") return new Response(null, { status: 404 });
    if (incoming.pathname === "/api" || incoming.pathname.startsWith("/api/")) {
      const target = upstreamFor(env.PROFILY_API_ORIGIN, incoming);
      if (!target) return apiError(503, "api_origin_unconfigured");
      const outbound = new Request(target, request);
      for (const header of [...outbound.headers.keys()]) {
        if (header === "host" || header === "forwarded" || header.startsWith("x-forwarded-"))
          outbound.headers.delete(header);
      }
      try {
        const upstream = await fetch(outbound, { redirect: "manual" });
        const response = new Response(upstream.body, upstream);
        response.headers.set("cache-control", "no-store");
        return response;
      } catch {
        return apiError(502, "api_unavailable");
      }
    }
    if (!env.ASSETS) return apiError(503, "assets_unconfigured");
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [name, value] of Object.entries(sitePolicy.globalHeaders)) {
      response.headers.set(name, value);
    }
    return response;
  },
};
