import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function stripAnsi(value: string): string {
  const escapeCharacter = String.fromCharCode(27);
  let result = "";
  let inEscape = false;
  for (const character of value) {
    if (character === escapeCharacter) {
      inEscape = true;
      continue;
    }
    if (inEscape) {
      if (character >= "@" && character <= "~") inEscape = false;
      continue;
    }
    result += character;
  }
  return result;
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name}_required_for_floci_terraform`);
  return value;
}

async function json(path: string): Promise<Record<string, unknown>> {
  const endpoint = required("FLOCI_AZ_ENDPOINT").replace(/\/$/, "");
  const response = await fetch(`${endpoint}/${path.replace(/^\//, "")}`);
  if (!response.ok) throw new Error(`floci_metadata_http_${response.status}`);
  return (await response.json()) as Record<string, unknown>;
}

function run(action: string, env: NodeJS.ProcessEnv, args: string[] = []): void {
  const result = spawnSync("npx", ["tsx", "scripts/terraform.ts", action, ...args], {
    stdio: "inherit",
    env,
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function stateContains(address: string, env: NodeJS.ProcessEnv): boolean {
  const stateOutputDirectory = mkdtempSync(join(tmpdir(), "floci-terraform-state-"));
  const stateOutputFile = join(stateOutputDirectory, "state-list.txt");
  const result = spawnSync("npx", ["tsx", "scripts/terraform.ts", "state-list"], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...env, TERRAFORM_OUTPUT_FILE: stateOutputFile },
    shell: process.platform === "win32",
  });
  try {
    if (result.status !== 0) process.exit(result.status ?? 1);
    const output = stripAnsi(readFileSync(stateOutputFile, "utf8"));
    return output.split(/\r?\n/).some((line) => line.trim() === address);
  } finally {
    rmSync(stateOutputDirectory, { recursive: true, force: true });
  }
}

async function accessToken(
  endpoint: URL,
  tenantId: string,
  clientId: string,
  clientSecret: string,
): Promise<string> {
  const tokenUrl = new URL(`/${tenantId}/oauth2/v2.0/token`, `${endpoint.origin}/`);
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
      scope: `${endpoint.origin}/.default`,
    }),
  });
  if (!response.ok) throw new Error(`floci_token_http_${response.status}`);
  const payload = (await response.json()) as { access_token?: unknown };
  const token = typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  if (!token) throw new Error("floci_token_missing");
  return token;
}

async function putArmResource(
  endpoint: URL,
  resourceId: string,
  apiVersion: string,
  body: Record<string, unknown>,
  token: string,
): Promise<void> {
  const url = new URL(resourceId, `${endpoint.origin}/`);
  url.searchParams.set("api-version", apiVersion);
  const response = await fetch(url, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`floci_arm_put_http_${response.status}`);
}

function sqlIdentifier(value: string, name: string): string {
  if (!/^[a-z0-9-]+$/.test(value)) throw new Error(`${name}_invalid`);
  return value;
}

async function materializeFlociSqlDatabase(
  endpoint: URL,
  storageName: string,
  base: string,
  sqlPassword: string,
  environment: NodeJS.ProcessEnv,
): Promise<void> {
  const sqlcmdPath = required("FLOCI_SQLCMD_PATH");
  const sqlLogin = required("FLOCI_SQL_ADMIN_LOGIN");
  const databaseName = sqlIdentifier(`${base}-db`, "floci_sql_database");
  const serverName = sqlIdentifier(`${base}-sql`, "floci_sql_server");
  const connectUrl = `${endpoint.origin}/${storageName}-sql/servers/${serverName}/databases/${databaseName}/connect`;
  const query = `IF DB_ID(N'${databaseName}') IS NULL CREATE DATABASE [${databaseName}];`;
  let lastFailure = "unavailable";

  for (let attempt = 1; attempt <= 60; attempt += 1) {
    try {
      const response = await fetch(connectUrl);
      if (!response.ok) {
        lastFailure = `connect_http_${response.status}`;
      } else {
        const connection = (await response.json()) as { host?: unknown; port?: unknown };
        const host = typeof connection.host === "string" ? connection.host.trim() : "";
        const port = Number(connection.port);
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(host) || port !== 1433) {
          throw new Error("floci_sql_connection_invalid");
        }
        const result = spawnSync(
          "nix",
          [
            "run",
            ".#floci-az-managed",
            "--",
            "sql-exec",
            sqlcmdPath,
            "-C",
            "-S",
            "localhost",
            "-U",
            sqlLogin,
            "-d",
            "master",
            "-Q",
            query,
          ],
          {
            stdio: "ignore",
            env: { ...environment, FLOCI_SQL_PASSWORD: sqlPassword, FLOCI_SQL_SERVER: serverName },
          },
        );
        if (result.status === 0) {
          console.log("Floci AZ managed SQL database is queryable.");
          return;
        }
        lastFailure = `sqlcmd_status_${result.status ?? "unknown"}`;
      }
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : "sql_materialization_failed";
    }
    if (attempt === 60) break;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }

  throw new Error(`floci_sql_database_not_queryable:${lastFailure}`);
}

async function ensureFlociResources(
  endpoint: URL,
  subscriptionId: string,
  tenantId: string,
  clientId: string,
  clientSecret: string,
  sqlPassword: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  const prefix = required("RESOURCE_PREFIX");
  const deploymentEnvironment = required("FLOCI_TERRAFORM_ENVIRONMENT");
  const location = required("FLOCI_AZ_LOCATION");
  const sqlLogin = required("FLOCI_SQL_ADMIN_LOGIN");
  const storageName = required("FLOCI_STORAGE_ACCOUNT_NAME");
  const base = `${prefix}-${deploymentEnvironment}`;
  const resourceGroup = `/subscriptions/${subscriptionId}/resourceGroups/${base}-rg`;
  const storage = `${resourceGroup}/providers/Microsoft.Storage/storageAccounts/${storageName}`;
  const sqlServer = `${resourceGroup}/providers/Microsoft.Sql/servers/${base}-sql`;
  const sqlDatabase = `${sqlServer}/databases/${base}-db`;
  const queueParent = `${storage}/queueServices/default/queues`;
  const queueNames = [
    `${prefix}-applications`,
    `${prefix}-discovery`,
    `${prefix}-application-dead`,
  ];
  const token = await accessToken(endpoint, tenantId, clientId, clientSecret);
  const sqlServerBody = {
    location,
    properties: {
      administratorLogin: sqlLogin,
      administratorLoginPassword: sqlPassword,
      minimalTlsVersion: "1.2",
      publicNetworkAccess: "Enabled",
      version: "12.0",
    },
  };
  const sqlDatabaseBody = {
    location,
    sku: {
      name: "GP_S_Gen5_2",
      tier: "GeneralPurpose",
      family: "Gen5",
      capacity: 2,
    },
    properties: {
      autoPauseDelay: 60,
      minCapacity: 0.5,
      maxSizeBytes: 32 * 1024 * 1024 * 1024,
      useFreeLimit: true,
      freeLimitExhaustionBehavior: "AutoPause",
      requestedBackupStorageRedundancy: "Local",
      zoneRedundant: false,
    },
  };

  await putArmResource(endpoint, sqlServer, "2021-02-01-preview", sqlServerBody, token);
  await putArmResource(endpoint, sqlDatabase, "2021-02-01-preview", sqlDatabaseBody, token);
  for (const queueName of queueNames) {
    await putArmResource(endpoint, `${queueParent}/${queueName}`, "2022-09-01", {}, token);
  }

  const imports = [
    ["azapi_resource.sql_server", `${sqlServer}?api-version=2021-02-01-preview`],
    ["azapi_resource.sql_database", `${sqlDatabase}?api-version=2021-02-01-preview`],
    ["azapi_resource.applications_queue", `${queueParent}/${queueNames[0]}?api-version=2022-09-01`],
    ["azapi_resource.discovery_queue", `${queueParent}/${queueNames[1]}?api-version=2022-09-01`],
    ["azapi_resource.dead_letter_queue", `${queueParent}/${queueNames[2]}?api-version=2022-09-01`],
  ] as const;
  for (const [address, resourceId] of imports) {
    if (!stateContains(address, env)) run("import", env, [address, resourceId]);
  }
  await materializeFlociSqlDatabase(endpoint, storageName, base, sqlPassword, env);
}

const endpoint = new URL(required("FLOCI_AZ_ENDPOINT"));
if (process.env.FLOCI_AZ_TLS_ENABLED === "true") endpoint.protocol = "https:";
const subscriptions = await json("subscriptions");
const subscription = (subscriptions.value as Array<Record<string, unknown>> | undefined)?.[0];
if (!subscription) throw new Error("floci_subscription_missing");
const subscriptionId = String(subscription.subscriptionId ?? "").trim();
const tenantId = String(subscription.tenantId ?? "").trim();
if (!subscriptionId || !tenantId) throw new Error("floci_subscription_identity_missing");

const clientId = process.env.FLOCI_TERRAFORM_CLIENT_ID?.trim() || randomUUID();
const clientSecret =
  process.env.FLOCI_TERRAFORM_CLIENT_SECRET?.trim() || randomBytes(24).toString("hex");
const sqlPassword = required("FLOCI_SQL_PASSWORD");

const environment: NodeJS.ProcessEnv = {
  ...process.env,
  TERRAFORM_DIRECTORY: process.env.FLOCI_TERRAFORM_DIRECTORY?.trim() || "infra/terraform/floci",
  TERRAFORM_REMOTE_STATE: "false",
  TF_VAR_metadata_host: `${endpoint.hostname}:${endpoint.port || (endpoint.protocol === "https:" ? "443" : "80")}`,
  TF_VAR_arm_endpoint: endpoint.origin,
  TF_VAR_subscription_id: subscriptionId,
  TF_VAR_tenant_id: tenantId,
  TF_VAR_client_id: clientId,
  TF_VAR_client_secret: clientSecret,
  TF_VAR_resource_prefix: required("RESOURCE_PREFIX"),
  TF_VAR_environment: required("FLOCI_TERRAFORM_ENVIRONMENT"),
  TF_VAR_location: required("FLOCI_AZ_LOCATION"),
  TF_VAR_sql_admin_login: required("FLOCI_SQL_ADMIN_LOGIN"),
  TF_VAR_storage_account_name: required("FLOCI_STORAGE_ACCOUNT_NAME"),
  TF_VAR_sql_admin_password: sqlPassword,
  ARM_ENVIRONMENT: "custom",
  ARM_RESOURCE_MANAGER_ENDPOINT: endpoint.origin,
  ARM_RESOURCE_MANAGER_AUDIENCE: `${endpoint.origin}/`,
  ARM_ACTIVE_DIRECTORY_AUTHORITY_HOST: `${endpoint.origin}/`,
  ARM_SUBSCRIPTION_ID: subscriptionId,
  ARM_TENANT_ID: tenantId,
  ARM_CLIENT_ID: clientId,
  ARM_CLIENT_SECRET: clientSecret,
  ARM_USE_CLI: "false",
  ARM_SKIP_PROVIDER_REGISTRATION: "true",
};

run("validate", environment);
run("apply", environment, [
  "-target=azurerm_resource_group.main",
  "-target=azurerm_storage_account.main",
]);
await ensureFlociResources(
  endpoint,
  subscriptionId,
  tenantId,
  clientId,
  clientSecret,
  sqlPassword,
  environment,
);
run("plan", environment);
run("apply", environment);

const outputFile = process.env.TERRAFORM_OUTPUT_FILE?.trim();
const runnerOutputFile = join(
  mkdtempSync(join(tmpdir(), "floci-terraform-output-")),
  "output.json",
);
run("output", { ...environment, TERRAFORM_OUTPUT_FILE: runnerOutputFile });
const jsonOutputFile = process.env.FLOCI_TERRAFORM_OUTPUT_JSON_FILE?.trim();
if (jsonOutputFile) copyFileSync(runnerOutputFile, jsonOutputFile);
if (outputFile) {
  const outputs = JSON.parse(readFileSync(runnerOutputFile, "utf8")) as Record<
    string,
    { value?: unknown }
  >;
  const githubEnv = outputFile;
  for (const [name, output] of Object.entries(outputs)) {
    if (typeof output.value !== "string") continue;
    const key = `FLOCI_TERRAFORM_${name.toUpperCase()}`;
    appendFileSync(
      githubEnv,
      `${key}<<FLOCI_TERRAFORM_OUTPUT\n${output.value}\nFLOCI_TERRAFORM_OUTPUT\n`,
    );
  }
}
console.log("Floci AZ Terraform runtime resources applied.");
