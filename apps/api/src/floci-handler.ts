import { randomUUID } from "node:crypto";
import azFuncPkg, {
  type HttpRequest as AzureHttpRequest,
  type HttpResponseInit,
} from "@azure/functions";
import { toError } from "./http.js";
import { getCorsHeaders } from "./security.js";

const { app, HttpRequest } = azFuncPkg as unknown as {
  app: Record<string, unknown>;
  HttpRequest: new (init: Record<string, unknown>) => AzureHttpRequest;
};

type RegisteredHandler = (
  request: AzureHttpRequest,
  context: unknown,
) => Promise<HttpResponseInit | null | undefined>;

type RegisteredRoute = {
  methods: string[];
  route: string;
  handler: RegisteredHandler;
  regex: RegExp;
  paramNames: string[];
};

type FlociRequest = {
  method?: string;
  url?: string;
  params?: Record<string, string>;
  headers?: Record<string, string>;
  query?: Record<string, string> | URLSearchParams;
  rawBody?: unknown;
  body?: unknown;
};

const FLOCI_ROUTE_QUERY = "__floci_route";

const routes: RegisteredRoute[] = [];
const originalHttp = app.http as ((name: string, options: unknown) => void) | undefined;
app.http = (
  _name: string,
  options: {
    methods?: string[];
    route?: string;
    handler: RegisteredHandler;
  },
) => {
  const route = (options.route ?? _name).replace(/^\//, "");
  const paramNames: string[] = [];
  const pattern = route.replace(/{([^}]+)}/g, (_match, name: string) => {
    paramNames.push(name);
    return "([^/]+)";
  });
  routes.push({
    methods: (options.methods ?? ["GET", "POST"]).map((method) => method.toUpperCase()),
    route,
    handler: options.handler,
    regex: new RegExp(`^/?(?:api/)?${pattern}/?$`),
    paramNames,
  });
  if (typeof originalHttp === "function") originalHttp.call(app, _name, options);
};

await import("./index.js");

function normalizeRequestPath(value: string): string {
  let path = value.split("?", 1)[0] ?? "";
  const httpMarker = path.indexOf("/http/");
  if (httpMarker >= 0) {
    path = path.slice(httpMarker + "/http/".length);
  } else if (path.startsWith("http/")) {
    path = path.slice("http/".length);
  } else if (path.endsWith("/http")) {
    path = "";
  }
  return path
    .replace(/^\/api\/[^/]+\/[^/]+\/?/, "")
    .replace(/^\/api\/?/, "")
    .replace(/^\/+/, "");
}

function queryValue(query: FlociRequest["query"], name: string): string | undefined {
  if (query instanceof URLSearchParams) return query.get(name) ?? undefined;
  return query?.[name];
}

function requestQuery(query: FlociRequest["query"]): URLSearchParams {
  const normalized =
    query instanceof URLSearchParams
      ? new URLSearchParams(query)
      : new URLSearchParams(Object.entries(query ?? {}));
  normalized.delete(FLOCI_ROUTE_QUERY);
  return normalized;
}

function requestPath(request: FlociRequest): string {
  const captured = request.params?.route;
  if (captured) return normalizeRequestPath(captured);
  const flociRoute = queryValue(request.query, FLOCI_ROUTE_QUERY);
  if (flociRoute) return normalizeRequestPath(flociRoute);
  return normalizeRequestPath(new URL(request.url ?? "http://floci.invalid/").pathname);
}

function responseForFunctionsHost(response: HttpResponseInit | null | undefined, origin?: string) {
  return {
    status: response?.status ?? 200,
    headers: getCorsHeaders(origin, response?.headers as Record<string, string | string[]>),
    body: response?.jsonBody === undefined ? response?.body : JSON.stringify(response.jsonBody),
  };
}

export async function handler(
  context: { invocationId?: string; req?: unknown; res?: unknown },
  request: FlociRequest,
) {
  const method = String(request?.method ?? "GET").toUpperCase();
  const path = requestPath(request);
  const matchRoute = routes.find((candidate) => {
    return candidate.methods.includes(method) && candidate.regex.test(path);
  });
  if (!matchRoute) {
    context.res = {
      status: 404,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ ok: false, error: { message: "Route not found" } }),
    };
    return context.res;
  }

  const match = path.match(matchRoute.regex);
  const params: Record<string, string> = {};
  matchRoute.paramNames.forEach((name, index) => {
    const value = match?.[index + 1];
    params[name] = value ? decodeURIComponent(value) : "";
  });
  const body = request?.rawBody ?? request?.body;
  const azureRequest = new HttpRequest({
    method,
    url: request?.url,
    headers: request?.headers ?? {},
    params,
    query: requestQuery(request?.query),
    ...(body === undefined
      ? {}
      : { body: typeof body === "string" ? { string: body } : { json: body } }),
  });

  try {
    const response = await matchRoute.handler(azureRequest, {
      invocationId: context.invocationId ?? randomUUID(),
    });
    context.res = responseForFunctionsHost(response, request?.headers?.origin);
  } catch (error) {
    context.res = responseForFunctionsHost(toError(error), request?.headers?.origin);
  }
  return context.res;
}
