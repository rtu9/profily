import "dotenv/config";
import { spawnSync } from "node:child_process";

const FLOCI_ROUTE_QUERY = "__floci_route";

type WarmupRoute = {
  path: string;
  expectedStatus: number;
};

const warmupRoutes: WarmupRoute[] = [
  { path: "schema", expectedStatus: 200 },
  { path: "candidate/dashboard", expectedStatus: 401 },
  { path: "candidate/profile", expectedStatus: 401 },
];

function requestUrl(invokeUrl: string, routePath: string): string {
  const target = new URL(routePath, `${invokeUrl.replace(/\/$/, "")}/`);
  target.searchParams.set(FLOCI_ROUTE_QUERY, routePath);
  return target.toString();
}

async function getFunctionsRoute(
  invokeUrl: string,
  routePath: string,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(requestUrl(invokeUrl, routePath), { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForFunctionsHealth(invokeUrl: string): Promise<void> {
  const healthUrl = requestUrl(invokeUrl, "health");
  const deadline = Date.now() + 120_000;
  let lastStatus = "unavailable";

  while (Date.now() < deadline) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetch(healthUrl, { signal: controller.signal });
      const body = (await response.json()) as { ok?: boolean };
      if (response.ok && body.ok === true) {
        console.log("[e2e] Floci Functions health is ready");
        return;
      }
      lastStatus = `HTTP ${response.status}`;
    } catch (error) {
      lastStatus = error instanceof Error ? error.message : "request failed";
    } finally {
      clearTimeout(timeout);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(`Floci Functions health did not become ready: ${lastStatus}`);
}

async function warmFunctionsRoutes(invokeUrl: string): Promise<void> {
  const deadline = Date.now() + 120_000;

  for (const route of warmupRoutes) {
    let lastStatus = "unavailable";
    while (Date.now() < deadline) {
      try {
        const response = await getFunctionsRoute(invokeUrl, route.path, 30_000);
        if (response.status === route.expectedStatus) {
          console.log(`[e2e] Floci Functions route warmed: ${route.path}`);
          break;
        }
        lastStatus = `HTTP ${response.status}`;
      } catch (error) {
        lastStatus = error instanceof Error ? error.message : "request failed";
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    if (Date.now() >= deadline) {
      throw new Error(`Floci Functions route did not become ready: ${route.path} (${lastStatus})`);
    }
  }
}

const config = process.argv[2] ?? "playwright.config.ts";
const deployment = spawnSync("npx", ["tsx", "scripts/deploy-floci-functions.ts"], {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32",
});
if (deployment.status !== 0) process.exit(deployment.status ?? 1);

const endpoint = process.env.FLOCI_AZ_ENDPOINT?.replace(/\/$/, "");
const account = process.env.FLOCI_STORAGE_ACCOUNT_NAME;
const appSlug = process.env.APP_SLUG?.trim();
const functionApp =
  process.env.FLOCI_FUNCTION_APP_NAME?.trim() || (appSlug ? `${appSlug}-functions` : "");
if (!endpoint || !account || !appSlug || !functionApp) {
  throw new Error("FLOCI_AZ_ENDPOINT, FLOCI_STORAGE_ACCOUNT_NAME, and APP_SLUG are required");
}

const invokeUrl = `${endpoint}/${account}-functions/api/${functionApp}/http`;
await waitForFunctionsHealth(invokeUrl);
await warmFunctionsRoutes(invokeUrl);

const playwrightArgs = ["playwright", "test", "--config", config];
if (!process.env.CI) {
  playwrightArgs.push("--workers=1");
}
const result = spawnSync("npx", playwrightArgs, {
  stdio: "inherit",
  env: {
    ...process.env,
    FLOCI_FUNCTIONS_INVOKE_URL: invokeUrl,
  },
  shell: process.platform === "win32",
});
process.exit(result.status ?? 1);
