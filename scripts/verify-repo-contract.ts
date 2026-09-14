import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const ignored = new Set([
  "node_modules",
  ".next",
  "dist",
  "out",
  ".git",
  ".terraform",
  "coverage",
  "playwright-report",
  "test-results",
]);
const sourceExtensions = new Set([".js", ".mjs", ".cjs"]);
const publicForbiddenNames = new Set([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
]);
const failures: string[] = [];
const forbiddenBrandLiterals = [
  new RegExp("\bpro" + "fily\b", "i"),
  new RegExp("\bpro" + "filey\b", "i"),
];
function walk(directory: string, visitor: (absolute: string) => void): void {
  for (const name of readdirSync(directory)) {
    if (ignored.has(name)) continue;
    const absolute = join(directory, name);
    const stat = statSync(absolute);
    if (stat.isDirectory()) walk(absolute, visitor);
    else visitor(absolute);
  }
}
walk(root, (absolute) => {
  const rel = relative(root, absolute).split(sep).join("/");
  if (sourceExtensions.has(extname(absolute))) {
    failures.push(`JavaScript source/configuration is forbidden: ${rel}`);
  }
  const isEnvironmentFile =
    rel === ".env" || rel.startsWith(".env.") || rel.endsWith("/.env") || rel.includes("/.env.");
  const content = readFileSync(absolute);
  if (!isEnvironmentFile && !content.includes(0)) {
    const text = content.toString("utf8");
    for (const pattern of forbiddenBrandLiterals) {
      if (pattern.test(text)) {
        failures.push(
          "Hard-coded legacy product name is forbidden; use APP_NAME/APP_SLUG/resource configuration: " +
            rel,
        );
      }
    }
  }
  if (rel.startsWith("apps/web/public/")) {
    const base = rel.split("/").at(-1) ?? "";
    if (
      sourceExtensions.has(extname(absolute)) ||
      publicForbiddenNames.has(base) ||
      /.(?:tgz|tar|zip)$/i.test(base)
    ) {
      failures.push(`Package/JavaScript artifact is forbidden under public/: ${rel}`);
    }
    if (rel.includes("/node_modules/")) {
      failures.push(`node_modules is forbidden under public/: ${rel}`);
    }
  }
});
const expectedCss = `@import "tailwindcss";
@import "katex/dist/katex.min.css";
@plugin "daisyui" {
themes: dracula --default --prefersdark, cupcake, retro, coffee, light, dark;
}
@theme {
--font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
}
`;
const cssPath = join(root, "apps/web/src/app/globals.css");
if (readFileSync(cssPath, "utf8") !== expectedCss) {
  failures.push("apps/web/src/app/globals.css changed from the immutable CSS contract");
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("Repository contracts passed.");
