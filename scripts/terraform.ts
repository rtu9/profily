import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const action = process.argv[2];
if (!action || !new Set(["validate", "plan", "apply", "output"]).has(action)) {
  console.error(
    "Usage: npm run infra:validate or tsx scripts/terraform.ts <validate|plan|apply|output>",
  );
  process.exit(2);
}

const directory = "infra/terraform";
const hasNativeTerraform =
  spawnSync(process.platform === "win32" ? "where" : "which", ["terraform"], { stdio: "ignore" })
    .status === 0;

function runTerraform(args: string[]) {
  if (hasNativeTerraform) {
    return spawnSync("terraform", [`-chdir=${directory}`, ...args], { stdio: "inherit" });
  }
  const root = resolve(process.cwd());
  return spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "-v",
      `${root}:/workspace`,
      "-w",
      "/workspace/infra/terraform",
      "hashicorp/terraform:latest",
      ...args,
    ],
    { stdio: "inherit" },
  );
}

const init = runTerraform(["init", "-input=false"]);
if (init.status !== 0) process.exit(init.status ?? 1);

const args =
  action === "validate"
    ? ["validate"]
    : action === "plan"
      ? ["plan", "-input=false"]
      : action === "apply"
        ? ["apply", "-input=false"]
        : ["output", "-json"];

const result = runTerraform(args);
process.exit(result.status ?? 1);
