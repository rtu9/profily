import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const action = process.argv[2];
const supportedActions = new Set(["validate", "plan", "apply", "output", "state-list", "import"]);
if (!action || !supportedActions.has(action)) {
  console.error(
    "Usage: npm run infra:validate or tsx scripts/terraform.ts <validate|plan|apply|output|state-list|import>",
  );
  process.exit(2);
}

if (action === "import" && process.argv.length !== 5) {
  console.error("Usage: tsx scripts/terraform.ts import <resource-address> <resource-id>");
  process.exit(2);
}
const importAddress = process.argv[3] ?? "";
const importId = process.argv[4] ?? "";
const extraArgs = action === "plan" || action === "apply" ? process.argv.slice(3) : [];

const directory = process.env.TERRAFORM_DIRECTORY?.trim() || "infra/terraform";
const dockerImage = process.env.TERRAFORM_DOCKER_IMAGE?.trim() || "hashicorp/terraform:1.9.8";
const useRemoteState = process.env.TERRAFORM_REMOTE_STATE === "true";
const backendConfig = process.env.TERRAFORM_BACKEND_CONFIG?.trim();
if (useRemoteState && !backendConfig) {
  throw new Error("TERRAFORM_BACKEND_CONFIG_required_for_remote_state");
}
const hasNativeTerraform =
  spawnSync(process.platform === "win32" ? "where" : "which", ["terraform"], { stdio: "ignore" })
    .status === 0;

function runTerraform(args: string[], captureOutput = false) {
  const stdio: "inherit" | ["ignore", "pipe", "inherit"] = captureOutput
    ? ["ignore", "pipe", "inherit"]
    : "inherit";
  if (hasNativeTerraform) {
    return spawnSync("terraform", [`-chdir=${directory}`, ...args], { stdio });
  }
  const root = resolve(process.cwd());
  const caCertificate = process.env.TERRAFORM_CA_CERTIFICATE?.trim();
  const envDirectory = mkdtempSync(join(tmpdir(), "terraform-env-"));
  const envFile = join(envDirectory, "variables.env");
  const terraformVariables = Object.entries(process.env)
    .filter(
      ([name, value]) =>
        (name.startsWith("TF_VAR_") || name.startsWith("ARM_")) && value !== undefined,
    )
    .map(([name, value]) => `${name}=${value}`)
    .join("\n");
  writeFileSync(envFile, `${terraformVariables}\n`, { mode: 0o600 });
  try {
    return spawnSync(
      "docker",
      [
        "run",
        "--rm",
        "--network=host",
        "--env-file",
        envFile,
        "-v",
        `${root}:/workspace`,
        ...(caCertificate ? ["-v", `${caCertificate}:/workspace/.terraform-ca.crt:ro`] : []),
        ...(caCertificate ? ["-e", "SSL_CERT_FILE=/workspace/.terraform-ca.crt"] : []),
        "-w",
        `/workspace/${directory}`,
        dockerImage,
        ...args,
      ],
      { stdio },
    );
  } finally {
    rmSync(envDirectory, { recursive: true, force: true });
  }
}

const init = runTerraform([
  "init",
  "-input=false",
  ...(useRemoteState ? ["-reconfigure", `-backend-config=${backendConfig}`] : ["-backend=false"]),
]);
if (init.status !== 0) process.exit(init.status ?? 1);

const args =
  action === "validate"
    ? ["validate"]
    : action === "plan"
      ? ["plan", "-input=false", ...extraArgs]
      : action === "apply"
        ? ["apply", "-input=false", "-auto-approve", ...extraArgs]
        : action === "output"
          ? ["output", "-json"]
          : action === "state-list"
            ? ["state", "list"]
            : ["import", "-input=false", importAddress, importId];

const outputFile = process.env.TERRAFORM_OUTPUT_FILE?.trim();
const result = runTerraform(
  args,
  (action === "output" && Boolean(outputFile)) || action === "state-list",
);
if (outputFile && result.stdout !== null && result.stdout !== undefined) {
  writeFileSync(outputFile, result.stdout);
}
process.exit(result.status ?? 1);
