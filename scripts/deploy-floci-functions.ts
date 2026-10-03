import { execFileSync } from "node:child_process";
import {
  cpSync,
  createWriteStream,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ZipArchive } from "archiver";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const endpoint = required("FLOCI_AZ_ENDPOINT").replace(/\/$/, "");
const storageAccount = required("FLOCI_STORAGE_ACCOUNT_NAME");
const appSlug = required("APP_SLUG");
const functionApp = process.env.FLOCI_FUNCTION_APP_NAME?.trim() || `${appSlug}-functions`;
const functionsBase = `${endpoint}/${storageAccount}-functions`;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name}_required_for_floci_functions`);
  return value;
}

function workspacePackageNames(): string[] {
  return ["db", "domain", "integrations", "shared"];
}

function runtimeDependencies(): Record<string, string> {
  const sources = [
    join(root, "apps/api/package.json"),
    ...workspacePackageNames().map((name) => join(root, "packages", name, "package.json")),
  ];
  const dependencies: Record<string, string> = {};
  for (const source of sources) {
    const packageJson = JSON.parse(readFileSync(source, "utf8")) as {
      dependencies?: Record<string, string>;
    };
    for (const [name, version] of Object.entries(packageJson.dependencies ?? {})) {
      if (!name.startsWith("@app/")) dependencies[name] = version;
    }
  }
  return dependencies;
}

function createPackage(): string {
  const directory = mkdtempSync(join(tmpdir(), `${appSlug}-floci-functions-`));
  mkdirSync(join(directory, "src"), { recursive: true });
  mkdirSync(join(directory, "node_modules", "@app"), { recursive: true });

  cpSync(join(root, "apps/api/dist/src"), join(directory, "src"), { recursive: true });
  mkdirSync(join(directory, "http"), { recursive: true });
  writeFileSync(
    join(directory, "http/index.js"),
    'export { handler } from "../src/floci-handler.js";\n',
  );
  writeFileSync(join(directory, "host.json"), JSON.stringify({ version: "2.0" }));
  writeFileSync(
    join(directory, "http/function.json"),
    JSON.stringify({
      bindings: [
        {
          authLevel: "anonymous",
          type: "httpTrigger",
          direction: "in",
          name: "req",
          methods: ["get", "post", "put", "patch", "delete", "options"],
          route: "{*route}",
        },
        { type: "http", direction: "out", name: "res" },
      ],
    }),
  );

  for (const name of workspacePackageNames()) {
    const source = join(root, "packages", name);
    const target = join(directory, "node_modules", "@app", name);
    mkdirSync(target, { recursive: true });
    cpSync(join(source, "dist"), join(target, "dist"), { recursive: true });
    const packageJson = JSON.parse(readFileSync(join(source, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
    packageJson.exports = { ".": "./dist/src/index.js" };
    packageJson.main = "./dist/src/index.js";
    delete packageJson.scripts;
    delete packageJson.devDependencies;
    writeFileSync(join(target, "package.json"), JSON.stringify(packageJson));
  }

  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({
      name: "floci-function-runtime",
      private: true,
      type: "module",
      dependencies: runtimeDependencies(),
    }),
  );
  execFileSync(
    "npm",
    ["install", "--omit=dev", "--ignore-scripts", "--no-package-lock", "--no-audit", "--no-fund"],
    {
      cwd: directory,
      stdio: "inherit",
    },
  );

  return directory;
}

async function createZip(directory: string, zipPath: string): Promise<void> {
  await new Promise<void>((resolvePromise, reject) => {
    const output = createWriteStream(zipPath);
    const archive = new ZipArchive({ zlib: { level: 9 } });
    output.on("close", resolvePromise);
    output.on("error", reject);
    archive.on("error", reject);
    archive.pipe(output);
    archive.directory(directory, false);
    void archive.finalize();
  });
}

function functionEnvironment(): Record<string, string> {
  const names = [
    "APP_MODE",
    "APP_NAME",
    "APP_TAGLINE",
    "APP_SLUG",
    "RESOURCE_PREFIX",
    "APP_COOKIE_PREFIX",
    "APP_ORIGIN",
    "CORS_ALLOWED_ORIGINS",
    "SESSION_SECRET",
    "DATA_ENCRYPTION_KEY",
    "DATABASE_URL",
    "FLOCI_FUNCTION_DATABASE_URL",
    "AZURE_STORAGE_CONNECTION_STRING",
    "FLOCI_FUNCTION_STORAGE_CONNECTION_STRING",
    "APPLICATION_QUEUE_NAME",
    "DISCOVERY_QUEUE_NAME",
    "APPLICATION_DEAD_LETTER_QUEUE_NAME",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_REDIRECT_URI",
    "GOOGLE_GMAIL_SCOPE",
    "RAZORPAY_API_BASE_URL",
    "RAZORPAYX_API_BASE_URL",
    "AGENTORBIT_BASE_URL",
    "AGENTORBIT_API_KEY",
    "AGENTORBIT_MODEL",
  ];
  const environment: Record<string, string> = {};
  for (const name of names) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = value;
  }
  if (environment.FLOCI_FUNCTION_DATABASE_URL) {
    environment.DATABASE_URL = environment.FLOCI_FUNCTION_DATABASE_URL;
  }
  if (environment.FLOCI_FUNCTION_STORAGE_CONNECTION_STRING) {
    environment.AZURE_STORAGE_CONNECTION_STRING =
      environment.FLOCI_FUNCTION_STORAGE_CONNECTION_STRING;
  }
  return environment;
}

async function putJson(url: string, body: unknown): Promise<void> {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(`floci_management_http_${response.status}: ${await response.text()}`);
}

async function main(): Promise<void> {
  const directory = createPackage();
  const zipPath = join(tmpdir(), `${appSlug}-floci-functions-${Date.now()}.zip`);
  try {
    await createZip(directory, zipPath);
    await putJson(`${functionsBase}/admin/apps/${encodeURIComponent(functionApp)}`, {
      runtime: "node",
      linuxFxVersion: "Node|22",
      environment: functionEnvironment(),
    });
    const zipBase64 = readFileSync(zipPath).toString("base64");
    await putJson(`${functionsBase}/admin/apps/${encodeURIComponent(functionApp)}/functions/http`, {
      handler: "index.handler",
      timeoutSeconds: 120,
      zipBase64,
    });
    process.stdout.write(`${functionsBase}/api/${functionApp}/http\n`);
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(zipPath, { force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
