import { spawn } from "node:child_process";

const child = spawn("docker", ["compose", "watch"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
child.on("exit", (code) => process.exit(code ?? 1));
child.on("error", (error) => {
  console.error(`Could not start Docker Compose Watch: ${error.message}`);
  process.exit(1);
});
