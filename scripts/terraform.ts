import { spawnSync } from "node:child_process";

const action = process.argv[2];
if (!action || !new Set(["validate", "plan", "apply", "output"]).has(action)) {
  console.error(
    "Usage: npm run infra:validate or tsx scripts/terraform.ts <validate|plan|apply|output>",
  );
  process.exit(2);
}
const directory = "infra/terraform";
const init = spawnSync("terraform", ["-chdir=" + directory, "init", "-input=false"], {
  stdio: "inherit",
});
if (init.status !== 0) process.exit(init.status ?? 1);
const args =
  action === "validate"
    ? ["validate"]
    : action === "plan"
      ? ["plan", "-input=false"]
      : action === "apply"
        ? ["apply", "-input=false"]
        : ["output", "-json"];
const result = spawnSync("terraform", ["-chdir=" + directory, ...args], { stdio: "inherit" });
process.exit(result.status ?? 1);
