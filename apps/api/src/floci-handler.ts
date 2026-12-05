import { randomUUID } from "node:crypto";
import azFuncPkg, {
  type HttpRequest as AzureHttpRequest,
  type HttpResponseInit,
} from "@azure/functions";
import { routes } from "./floci-app.js";
import { json, toError } from "./http.js";
import { isOriginAllowed } from "./security.js";

import "./index.js";

const { HttpRequest } = azFuncPkg as unknown as {
  HttpRequest: new (init: Record<string, unknown>) => AzureHttpRequest;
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
const FLOCI_ROUTE_ENCODING = "base64url:";

function decodeFlociRoute(value: string | undefined): string | undefined {
  if (!value?.startsWith(FLOCI_ROUTE_ENCODING)) return value;
  const encoded = value.slice(FLOCI_ROUTE_ENCODING.length);
  try {
    return Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    throw new Error("floci_route_encoding_invalid");
  }
}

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

function requestQuery(
  query: FlociRequest["query"],
  route: string | undefined,
): Record<string, string> {
  const normalized =
    query instanceof URLSearchParams
      ? new URLSearchParams(query)
      : new URLSearchParams(Object.entries(query ?? {}));
  normalized.delete(FLOCI_ROUTE_QUERY);
  const routeQueryStart = route?.indexOf("?") ?? -1;
  if (routeQueryStart >= 0) {
    const embeddedQuery = new URLSearchParams(route?.slice(routeQueryStart + 1));
    embeddedQuery.forEach((value, key) => {
      normalized.set(key, value);
    });
  }
  return Object.fromEntries(normalized.entries());
}

function requestPath(request: FlociRequest): string {
  const flociRoute = decodeFlociRoute(queryValue(request.query, FLOCI_ROUTE_QUERY));
  if (flociRoute) return normalizeRequestPath(flociRoute);
  const captured = request.params?.route;
  if (captured) return normalizeRequestPath(captured);
  return normalizeRequestPath(new URL(request.url ?? "http://floci.invalid/").pathname);
}

export function responseHeadersForFunctionsHost(headers: HttpResponseInit["headers"]) {
  if (!headers || (!Array.isArray(headers) && !(headers instanceof Headers))) return headers;
  const pairs = Array.isArray(headers) ? headers : Array.from(headers.entries());
  const normalized: Record<string, string | string[]> = Object.create(null);
  for (const [key, value] of pairs) {
    const name = key.toLowerCase();
    const existing = normalized[name];
    normalized[name] = existing === undefined ? value : [existing, value].flat();
  }
  return normalized;
}

function responseForFunctionsHost(response: HttpResponseInit | null | undefined) {
  return {
    status: response?.status ?? 200,
    // CORS is emitted once by the Floci-AZ gateway. Re-emitting it here would
    // make the gateway join duplicate values into an invalid browser header.
    headers: responseHeadersForFunctionsHost(response?.headers),
    body: response?.jsonBody === undefined ? response?.body : JSON.stringify(response.jsonBody),
  };
}

export async function handler(
  context: { invocationId?: string; req?: unknown; res?: unknown },
  request: FlociRequest,
) {
  const method = String(request?.method ?? "GET").toUpperCase();
  const origin = new Headers(request?.headers).get("origin");
  if (origin !== null && !isOriginAllowed(origin)) {
    context.res = responseForFunctionsHost(json(403, {
      ok: false,
      error: { code: "forbidden_origin", message: "Origin not allowed" },
    }));
    return context.res;
  }
  const rawFlociRoute = queryValue(request.query, FLOCI_ROUTE_QUERY);
  const rawParamRoute = request.params?.route;
  const flociRoute = decodeFlociRoute(rawFlociRoute ?? rawParamRoute);
  const path = requestPath(request);
  const matchRoute = routes
    .slice()
    .sort((a, b) => {
      const aWild = a.route.includes("{*");
      const bWild = b.route.includes("{*");
      if (aWild && !bWild) return 1;
      if (!aWild && bWild) return -1;
      return b.route.length - a.route.length;
    })
    .find((candidate) => {
      return candidate.methods.includes(method) && candidate.regex.test(path);
    });
  if (!matchRoute) {
    context.res = responseForFunctionsHost({
      status: 404,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      jsonBody: { ok: false, error: { message: "Route not found" } },
    });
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
    query: requestQuery(request?.query, flociRoute),
    ...(body === undefined
      ? {}
      : { body: typeof body === "string" ? { string: body } : { json: body } }),
  });

  try {
    const response = await matchRoute.handler(azureRequest, {
      invocationId: context.invocationId ?? randomUUID(),
    });
    context.res = responseForFunctionsHost(response);
  } catch (error) {
    context.res = responseForFunctionsHost(toError(error));
  }
  return context.res;
}
