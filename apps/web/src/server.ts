import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve out directory (supports running from repo root or apps/web)
let outDir = path.resolve(process.cwd(), "apps/web/out");
if (!fs.existsSync(outDir)) {
  outDir = path.resolve(process.cwd(), "out");
}
if (!fs.existsSync(outDir)) {
  outDir = path.resolve(__dirname, "../out");
}

const mimeTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
};

const apiTarget = process.env.API_ORIGIN || process.env.API_BASE_URL || "http://127.0.0.1:7071";

export function createWebServer(): http.Server {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost:3000");
    const pathname = url.pathname;

    // Health check
    if (pathname === "/health" || pathname === "/_health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ status: "ok", service: "web" }));
      return;
    }

    // Proxy /api/* to backend API
    if (pathname.startsWith("/api/") || pathname === "/api") {
      try {
        const targetUrl = new URL(url.pathname + url.search, apiTarget);
        const headers: http.OutgoingHttpHeaders = { ...req.headers };
        headers.host = targetUrl.host;

        const proxyReq = http.request(
          targetUrl,
          {
            method: req.method,
            headers,
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res);
          },
        );

        proxyReq.on("error", (err) => {
          console.error("[web-proxy] Gateway error:", err);
          res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
          const isDev = process.env.APP_MODE === "development";
          const message = isDev ? `Bad gateway: ${err.message}` : "Bad gateway";
          res.end(JSON.stringify({ ok: false, error: { message } }));
        });

        req.pipe(proxyReq);
        return;
      } catch (err) {
        console.error("[web-proxy] Internal proxy exception:", err);
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        const isDev = process.env.APP_MODE === "development";
        const message = isDev ? String(err) : "Internal server error";
        res.end(JSON.stringify({ ok: false, error: { message } }));
        return;
      }
    }

    // Serve static files from outDir
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    let filePath = path.join(outDir, safePath);

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      const indexHtml = path.join(filePath, "index.html");
      if (fs.existsSync(indexHtml)) {
        filePath = indexHtml;
      }
    } else if (!fs.existsSync(filePath)) {
      if (fs.existsSync(`${filePath}.html`)) {
        filePath = `${filePath}.html`;
      } else if (fs.existsSync(path.join(filePath, "index.html"))) {
        filePath = path.join(filePath, "index.html");
      } else {
        // 404 fallback
        const notFoundHtml = path.join(outDir, "404.html");
        if (fs.existsSync(notFoundHtml)) {
          filePath = notFoundHtml;
          res.statusCode = 404;
        } else {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Not Found");
          return;
        }
      }
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = mimeTypes[ext] || "application/octet-stream";

    try {
      const stream = fs.createReadStream(filePath);
      res.setHeader("Content-Type", contentType);
      stream.pipe(res);
    } catch {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    }
  });
}

const port = Number(process.env.PORT || 3000);
const server = createWebServer();

server.listen(port, "0.0.0.0", () => {
  console.log(
    `[web-server] Production Web server listening on http://0.0.0.0:${port} (serving ${outDir})`,
  );
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
