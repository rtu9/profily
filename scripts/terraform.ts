import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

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
const useRemoteState = process.env.TERRAFORM_REMOTE_STATE === "true";
const backendConfig = process.env.TERRAFORM_BACKEND_CONFIG?.trim();
if (useRemoteState && !backendConfig) {
  throw new Error("TERRAFORM_BACKEND_CONFIG_required_for_remote_state");
}
const hasTerraform =
  spawnSync(process.platform === "win32" ? "where" : "which", ["terraform"], { stdio: "ignore" })
    .status === 0;
if (!hasTerraform) throw new Error("terraform_required_on_path_run_inside_nix_develop");

function runTerraform(args: string[], captureOutput = false) {
  const stdio: "inherit" | ["ignore", "pipe", "inherit"] = captureOutput
    ? ["ignore", "pipe", "inherit"]
    : "inherit";
  return spawnSync("terraform", [`-chdir=${directory}`, ...args], { stdio });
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
