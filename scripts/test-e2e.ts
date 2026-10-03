import { spawnSync } from "node:child_process";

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

const result = spawnSync("npx", ["playwright", "test", "--config", config], {
  stdio: "inherit",
  env: {
    ...process.env,
    FLOCI_FUNCTIONS_INVOKE_URL: `${endpoint}/${account}-functions/api/${functionApp}/http`,
  },
  shell: process.platform === "win32",
});
process.exit(result.status ?? 1);
