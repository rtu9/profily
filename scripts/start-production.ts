import { type ChildProcess, spawn } from "node:child_process";
import { resolve } from "node:path";

const rootDir = resolve(import.meta.dirname, "..");

const children: ChildProcess[] = [];

function startProcess(
  name: string,
  command: string,
  args: string[],
  env: Record<string, string | undefined>,
) {
  const child = spawn(command, args, {
    cwd: rootDir,
    stdio: "inherit",
    env: { ...process.env, ...env },
    shell: process.platform === "win32",
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      console.log(`[${name}] exited with signal ${signal}`);
    } else if (code !== 0 && code !== null) {
      console.error(`[${name}] exited with code ${code}`);
      shutdown(code);
    }
  });

  child.on("error", (err) => {
    console.error(`[${name}] failed to start:`, err);
    shutdown(1);
  });

  children.push(child);
  return child;
}

let shuttingDown = false;
function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("Shutting down production services...");
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
  setTimeout(() => {
    for (const child of children) {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
    }
    process.exit(exitCode);
  }, 3000);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

console.log("Starting built production API server on port 7071...");
startProcess("api", "node", ["apps/api/dist/src/server.js"], {
  PORT: process.env.API_PORT || "7071",
  APP_MODE: process.env.APP_MODE || "production",
});

console.log("Starting production Web server on port 3000...");
startProcess("web", "node", ["apps/web/dist/server.js"], {
  PORT: process.env.PORT || "3000",
  API_ORIGIN: process.env.API_ORIGIN || "http://127.0.0.1:7071",
});
