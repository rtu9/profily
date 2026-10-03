import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.env.SWA_STATIC_ROOT?.trim() || "apps/web/out";
const index = join(root, "index.html");
if (!existsSync(index) || !statSync(index).isFile()) {
  throw new Error(`static_export_index_missing:${root}`);
}

const forbidden = new Set(["server.js", "server", "standalone"]);
const files: string[] = [];
function walk(directory: string): void {
  for (const name of readdirSync(directory)) {
    const absolute = join(directory, name);
    const stat = statSync(absolute);
    if (stat.isDirectory()) walk(absolute);
    else files.push(relative(root, absolute));
  }
}
walk(root);
for (const file of files) {
  if (forbidden.has(file) || file.endsWith("/server.js") || file.includes("/standalone/")) {
    throw new Error(`server_artifact_in_static_export:${file}`);
  }
}
if (!files.some((file) => file.endsWith(".html"))) {
  throw new Error(`static_export_html_missing:${root}`);
}
console.log(`Static export verified: ${files.length} files under ${root}`);
