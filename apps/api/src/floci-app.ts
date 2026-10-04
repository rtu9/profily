import { app as azureApp, type HttpRequest, type HttpResponseInit } from "@azure/functions";

export const app = azureApp;
export type { HttpRequest };

type RegisteredHandler = (
  request: unknown,
  context: unknown,
) => Promise<HttpResponseInit | null | undefined>;

type RouteOptions = {
  methods?: string[];
  route?: string;
  handler: RegisteredHandler;
};

const patchableApp = app as unknown as {
  http: (name: string, options: RouteOptions) => void;
};

export type RegisteredRoute = {
  methods: string[];
  route: string;
  handler: RegisteredHandler;
  regex: RegExp;
  paramNames: string[];
};

export const routes: RegisteredRoute[] = [];

patchableApp.http = (_name: string, options: RouteOptions) => {
  const route = (options.route ?? _name).replace(/^\//, "");
  const paramNames: string[] = [];
  const pattern = route
    .replace(/{\*([^}]+)}/g, (_match, name: string) => {
      paramNames.push(name);
      return "(.+)";
    })
    .replace(/{([^}]+)}/g, (_match, name: string) => {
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
};
