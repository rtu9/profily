import "dotenv/config";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ZipArchive } from "archiver";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const packageOnly = process.env.FUNCTION_PACKAGE_ONLY === "true";
const endpoint = packageOnly ? "" : required("FLOCI_AZ_ENDPOINT").replace(/\/$/, "");
const storageAccount = packageOnly ? "" : required("FLOCI_STORAGE_ACCOUNT_NAME");
const appSlug = required("APP_SLUG");
const functionApp = process.env.FLOCI_FUNCTION_APP_NAME?.trim() || `${appSlug}-functions`;
const functionsBase = endpoint ? `${endpoint}/${storageAccount}-functions` : "";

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

function rewriteRelativeJsImports(directory: string): void {
  const files: string[] = [];
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (entry.isFile() && path.endsWith(".js")) files.push(path);
    }
  };
  visit(directory);

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const rewritten = source.replace(
      /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.[^"']+)(["'])/g,
      (match, prefix: string, opening: string, specifier: string, closing: string) => {
        if (specifier.endsWith(".js") || specifier.endsWith(".json")) return match;
        const target = resolve(dirname(file), specifier);
        if (existsSync(`${target}.js`)) {
          return `${prefix}${opening}${specifier}.js${closing}`;
        }
        if (existsSync(join(target, "index.js"))) {
          return `${prefix}${opening}${specifier}/index.js${closing}`;
        }
        return match;
      },
    );
    if (rewritten !== source) writeFileSync(file, rewritten);
  }
}

function materializeSymlinks(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      const target = realpathSync(path);
      unlinkSync(path);
      cpSync(target, path, { recursive: statSync(target).isDirectory(), dereference: true });
    } else if (entry.isDirectory()) {
      materializeSymlinks(path);
    }
  }
}

function createPackage(directory: string): void {
  mkdirSync(join(directory, "src"), { recursive: true });

  cpSync(join(root, "apps/api/dist/src"), join(directory, "src"), { recursive: true });
  rewriteRelativeJsImports(join(directory, "src"));
  writeFileSync(
    join(directory, "index.cjs"),
    'module.exports = require("./src/floci-handler.js");\n',
  );
  writeFileSync(
    join(directory, "function.json"),
    JSON.stringify({
      scriptFile: "index.cjs",
      entryPoint: "handler",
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
  const corsSupport = process.env.CORS_SUPPORT_CREDENTIALS !== "false";
  writeFileSync(
    join(directory, "host.json"),
    JSON.stringify({
      version: "2.0",
      extensions: {
        http: {
          cors: {
            supportCredentials: corsSupport,
          },
        },
      },
    }),
  );

  writeFileSync(
    join(directory, "package.json"),
    JSON.stringify({
      name: "floci-function-runtime",
      private: true,
      type: "module",
      dependencies: runtimeDependencies(),
      overrides: JSON.parse(readFileSync(join(root, "package.json"), "utf8")).overrides,
    }),
  );
  execFileSync(
    "npm",
    [
      "install",
      "--omit=dev",
      "--ignore-scripts",
      "--no-package-lock",
      "--no-audit",
      "--no-fund",
      "--legacy-peer-deps",
    ],
    {
      cwd: directory,
      stdio: "inherit",
    },
  );

  // npm install prunes undeclared packages, so copy the private workspace
  // packages only after installing the external runtime dependencies.
  for (const name of workspacePackageNames()) {
    const source = join(root, "packages", name);
    const target = join(directory, "node_modules", "@app", name);
    mkdirSync(target, { recursive: true });
    cpSync(join(source, "dist"), join(target, "dist"), { recursive: true });
    const packageJson = JSON.parse(readFileSync(join(source, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
    packageJson.exports = { ".": "./dist/index.js" };
    packageJson.main = "./dist/index.js";
    delete packageJson.scripts;
    delete packageJson.devDependencies;
    writeFileSync(join(target, "package.json"), JSON.stringify(packageJson));
    rewriteRelativeJsImports(join(target, "dist"));
  }
}

function createStaticWebAppsManagedFunctionLayout(directory: string): void {
  mkdirSync(join(directory, "http"), { recursive: true });
  writeFileSync(join(directory, "host.json"), JSON.stringify({ version: "2.0" }));
  writeFileSync(
    join(directory, "http", "index.cjs"),
    'module.exports = require("../src/floci-handler.js");\n',
  );
  copyFileSync(join(directory, "function.json"), join(directory, "http", "function.json"));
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
    "CORS_SUPPORT_CREDENTIALS",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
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
    "OUTREACH_SCHEDULER_SECRET",
    "OUTREACH_SEND_RECOVERY_SECONDS",
    "AUTO_APPLY_SUPPORT_ENABLED",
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
  if (environment.CORS_SUPPORT_CREDENTIALS === "true") {
    environment["AzureFunctionsJobHost__extensions__http__cors__supportCredentials"] = "true";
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
  const directory = mkdtempSync(join(tmpdir(), `${appSlug}-floci-functions-`));
  const zipPath = join(tmpdir(), `${appSlug}-floci-functions-${Date.now()}.zip`);
  const packageOutputDirectory = process.env.FUNCTION_PACKAGE_OUTPUT_DIR?.trim();
  try {
    createPackage(directory);
    if (packageOnly && !packageOutputDirectory) {
      throw new Error("FUNCTION_PACKAGE_OUTPUT_DIR_required_for_package_only");
    }
    if (packageOutputDirectory) {
      rmSync(packageOutputDirectory, { recursive: true, force: true });
      mkdirSync(packageOutputDirectory, { recursive: true });
      cpSync(directory, packageOutputDirectory, { recursive: true });
      materializeSymlinks(packageOutputDirectory);
      createStaticWebAppsManagedFunctionLayout(packageOutputDirectory);
    }
    if (!packageOnly) {
      await createZip(directory, zipPath);
      await putJson(`${functionsBase}/admin/apps/${encodeURIComponent(functionApp)}`, {
        runtime: "node",
        linuxFxVersion: "Node|22",
        environment: functionEnvironment(),
      });
      const zipBase64 = readFileSync(zipPath).toString("base64");
      await putJson(
        `${functionsBase}/admin/apps/${encodeURIComponent(functionApp)}/functions/http`,
        {
          handler: "index.handler",
          timeoutSeconds: 120,
          zipBase64,
        },
      );
      process.stdout.write(`${functionsBase}/api/${functionApp}/http\n`);
    } else {
      process.stdout.write(`${packageOutputDirectory}\n`);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
    rmSync(zipPath, { force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
