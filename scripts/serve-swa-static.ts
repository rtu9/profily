import "dotenv/config";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

const staticRoot = path.resolve(process.env.SWA_STATIC_ROOT ?? "apps/web/out");
const functionsBase = required("FLOCI_FUNCTIONS_INVOKE_URL").replace(/\/$/, "");
const port = Number(process.env.SWA_STATIC_PORT ?? 3000);
const flociRouteQuery = "__floci_route";
const flociRouteEncoding = "base64url:";

function encodeFlociRoute(value: string): string {
  return `${flociRouteEncoding}${Buffer.from(value, "utf8").toString("base64url")}`;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name}_required_for_swa_shell`);
  return value;
}

const contentTypes: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function staticPath(urlPath: string): string {
  const decoded = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const safe = path.normalize(decoded).replace(/^([.][.][/\\])+/, "");
  const candidate = path.join(staticRoot, safe);
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    const index = path.join(candidate, "index.html");
    if (fs.existsSync(index)) return index;
  }
  if (fs.existsSync(candidate)) return candidate;
  if (fs.existsSync(`${candidate}.html`)) return `${candidate}.html`;
  return path.join(staticRoot, "index.html");
}

const server = http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url ?? "/", "http://swa.local");
  if (requestUrl.pathname === "/health") {
    response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ status: "ok", service: "static-swa-shell" }));
    return;
  }
  if (requestUrl.pathname === "/api" || requestUrl.pathname.startsWith("/api/")) {
    const apiPath = requestUrl.pathname.replace(/^\/api\/?/, "");
    const target = new URL(apiPath + requestUrl.search, `${functionsBase}/`);
    // Floci AZ 0.13.0 invokes the deployed function at /api/{app}/{function}
    // and does not preserve the wildcard suffix when proxying to the worker.
    // Carry the SWA route explicitly; the Functions adapter removes this
    // emulator-only value before constructing the Azure request query.
    target.searchParams.set(flociRouteQuery, encodeFlociRoute(`${apiPath}${requestUrl.search}`));
    const headers = { ...request.headers, host: target.host };
    const transport = target.protocol === "https:" ? https : http;
    const proxy = transport.request(target, { method: request.method, headers }, (upstream) => {
      response.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(response);
    });
    proxy.on("error", () => {
      response.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      response.end(
        JSON.stringify({ ok: false, error: { message: "Functions boundary unavailable" } }),
      );
    });
    request.pipe(proxy);
    return;
  }

  const file = staticPath(requestUrl.pathname);
  if (!fs.existsSync(file)) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not Found");
    return;
  }
  response.writeHead(200, {
    "content-type": contentTypes[path.extname(file)] ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
  });
  fs.createReadStream(file).pipe(response);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[swa-shell] serving built static export at http://127.0.0.1:${port}`);
  console.log(`[swa-shell] forwarding /api/* to ${functionsBase}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
