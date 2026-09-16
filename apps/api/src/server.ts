import { randomUUID } from "node:crypto";
import http from "node:http";
import azFuncPkg, {
  type HttpRequest as AzHttpRequest,
  type HttpResponseInit,
} from "@azure/functions";

const { app, HttpRequest } = azFuncPkg as unknown as {
  app: Record<string, unknown>;
  HttpRequest: new (init: Record<string, unknown>) => AzHttpRequest;
};

export interface HandlerResponse {
  status?: number;
  headers?: Record<string, string | string[]>;
  jsonBody?: unknown;
  body?: unknown;
}

export interface RegisteredRoute {
  name: string;
  methods: string[];
  route: string;
  handler: (
    req: AzHttpRequest,
    context: unknown,
  ) => Promise<HttpResponseInit | HandlerResponse | null | undefined>;
  regex: RegExp;
  paramNames: string[];
}

export const routes: RegisteredRoute[] = [];

// Intercept app.http to register all function handlers
const originalHttp = (app as Record<string, unknown>).http as
  | ((name: string, opts: unknown) => void)
  | undefined;
(app as Record<string, unknown>).http = (
  name: string,
  opts: {
    methods?: string[];
    route?: string;
    handler: (
      req: AzHttpRequest,
      context: unknown,
    ) => Promise<HttpResponseInit | HandlerResponse | null | undefined>;
  },
) => {
  const methods = (opts.methods || ["GET", "POST"]).map((m: string) => m.toUpperCase());
  const route = (opts.route || name).replace(/^\//, "");
  const paramNames: string[] = [];
  const regexPattern = route.replace(/{([^}]+)}/g, (_: string, n: string) => {
    paramNames.push(n);
    return "([^/]+)";
  });
  const regex = new RegExp(`^/?(?:api/)?${regexPattern}/?$`);
  routes.push({
    name,
    methods,
    route,
    handler: opts.handler,
    regex,
    paramNames,
  });
  if (typeof originalHttp === "function") {
    try {
      originalHttp.call(app, name, opts);
    } catch {
      // test mode or unsupported
    }
  }
};

// Import all functions to populate routes
await import("./index.js");

export function createApiServer(): http.Server {
  return http.createServer(async (req, res) => {
    const origin = req.headers.origin || "*";

    // Handle CORS preflight
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, Cookie, X-Requested-With",
        "Access-Control-Allow-Credentials": "true",
        "Access-Control-Max-Age": "86400",
      });
      res.end();
      return;
    }

    const fullUrl = `http://${req.headers.host || "localhost:7071"}${req.url || "/"}`;
    const url = new URL(fullUrl);
    const pathname = url.pathname.replace(/^\//, "");
    const method = (req.method || "GET").toUpperCase();

    // Health check convenience
    if (pathname === "health" || pathname === "api/health") {
      const healthRoute = routes.find((r) => r.route === "health");
      if (healthRoute) {
        try {
          const azReq = new HttpRequest({
            method: "GET",
            url: fullUrl,
            headers: req.headers as Record<string, string>,
          });
          const response = (await healthRoute.handler(azReq, { invocationId: randomUUID() })) as
            | HandlerResponse
            | null
            | undefined;
          res.writeHead(response?.status || 200, {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
          });
          res.end(JSON.stringify(response?.jsonBody || { status: "ok" }));
          return;
        } catch {
          // fall through
        }
      }
    }

    // Read request body if present
    let bodyStr: string | undefined;
    if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
      }
      if (chunks.length > 0) {
        bodyStr = Buffer.concat(chunks).toString("utf8");
      }
    }

    // Match route
    for (const r of routes) {
      const match = pathname.match(r.regex);
      if (match && r.methods.includes(method)) {
        const params: Record<string, string> = {};
        r.paramNames.forEach((name, i) => {
          const val = match[i + 1];
          params[name] = val ? decodeURIComponent(val) : "";
        });
        const query: Record<string, string> = {};
        for (const [k, v] of url.searchParams.entries()) {
          query[k] = v;
        }

        const reqInit: Record<string, unknown> = {
          method,
          url: fullUrl,
          headers: req.headers as Record<string, string>,
          params,
          query,
        };
        if (bodyStr !== undefined) {
          reqInit.body = { string: bodyStr };
        }
        const azReq = new HttpRequest(reqInit);

        try {
          const response = (await r.handler(azReq, { invocationId: randomUUID() })) as
            | HandlerResponse
            | null
            | undefined;
          const status = response?.status || 200;
          const headers: Record<string, string | string[]> = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Content-Type": "application/json; charset=utf-8",
          };

          if (response?.headers) {
            for (const [hk, hv] of Object.entries(response.headers)) {
              headers[hk.toLowerCase()] = hv as string;
            }
          }

          let responseBody = "";
          if (response?.jsonBody !== undefined) {
            responseBody = JSON.stringify(response.jsonBody);
            headers["content-type"] = "application/json; charset=utf-8";
          } else if (response?.body !== undefined) {
            responseBody =
              typeof response.body === "string" ? response.body : String(response.body);
          }

          res.writeHead(status, headers);
          res.end(responseBody);
          return;
        } catch (handlerErr) {
          const message = handlerErr instanceof Error ? handlerErr.message : String(handlerErr);
          res.writeHead(500, {
            "Content-Type": "application/json; charset=utf-8",
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
          });
          res.end(JSON.stringify({ ok: false, error: { message } }));
          return;
        }
      }
    }

    // No route matched
    res.writeHead(404, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
    });
    res.end(
      JSON.stringify({ ok: false, error: { message: `Route not found: ${method} /${pathname}` } }),
    );
  });
}

// Start server if directly executed
const port = Number(process.env.PORT || process.env.API_PORT || 7071);
const server = createApiServer();

server.listen(port, "0.0.0.0", () => {
  console.log(
    `[api-server] Production API server listening on http://0.0.0.0:${port} (${routes.length} routes registered)`,
  );
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
