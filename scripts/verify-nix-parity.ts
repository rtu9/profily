import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const failures: string[] = [];

function requireText(path: string, fragments: string[]): void {
  const text = read(path);
  for (const fragment of fragments) {
    if (!text.includes(fragment))
      failures.push(`${path} is missing Nix parity fragment: ${fragment}`);
  }
}

const flake = read("flake.nix");
const lock = read("flake.lock");
const workflow = read(".github/workflows/ci.yml");
if (!lock.includes('"rev": "61275724df52191b0da829d2434d3b2924b1fcd1"')) {
  failures.push("flake.lock does not pin the reviewed floci-nix revision.");
}

requireText("flake.nix", [
  'url = "github:NixOS/nixpkgs/nixos-unstable"',
  'url = "github:imxade/floci-nix/61275724df52191b0da829d2434d3b2924b1fcd1"',
  "floci-az-managed",
  "FLOCI_DOCKER_SOCKET",
  "FLOCI_AZ_SERVICES_FUNCTIONS_ENABLED",
  "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER",
  "sql-exec",
  "terraform",
  "nodejs_22",
]);
if (!/systems\s*=\s*\[\s*"x86_64-linux"\s+"aarch64-linux"\s*\]/s.test(flake)) {
  failures.push("flake.nix must define both x86_64-linux and aarch64-linux systems.");
}
requireText("flake.lock", [
  '"floci-nix"',
  '"nixpkgs"',
  '"rev": "61275724df52191b0da829d2434d3b2924b1fcd1"',
]);

const workflowFragments = [
  "DeterminateSystems/nix-installer-action@",
  "nix flake check --no-build",
  "nix develop .#ci --command nixfmt --check flake.nix",
  "nix develop .#ci --command actionlint .github/workflows/ci.yml",
  "nix run .#floci-az-managed -- start",
  "nix develop .#ci",
  "FLOCI_AZ_ENDPOINT:",
  "FLOCI_AZ_SERVICES_FUNCTIONS_ENABLED:",
  "FLOCI_AZ_SERVICES_SQL_ACCEPT_EULA:",
  "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER:",
  "FLOCI_AZ_NETWORK_NAME:",
  "FLOCI_SQLCMD_PATH",
  "FLOCI_SQL_SERVER",
  "FLOCI_AZ_SQL_CONTAINER_PREFIX",
  "sql-port",
  "npm ci",
  "npm run infra:floci",
  "npm run db:migrate",
  "npm run db:seed",
  "npm run contract",
  "npm run verify:nix",
  "npm run lint",
  "npm run typecheck",
  "npm test",
  "npm run build",
  "npm run verify:static",
  "npm run test:e2e",
  "npm run test:e2e:floci",
  "retention-days: 1",
  "permissions:",
  "contents: read",
];
for (const fragment of workflowFragments) {
  if (!workflow.includes(fragment)) {
    failures.push(`.github/workflows/ci.yml is missing Nix parity fragment: ${fragment}`);
  }
}

for (const forbidden of [
  "floci/floci-az:",
  "docker run",
  "docker network create",
  "FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER=mock",
  "FLOCI_AZ_SERVICES_FUNCTIONS_MODE=mock",
]) {
  if (workflow.includes(forbidden)) {
    failures.push(
      `.github/workflows/ci.yml must not contain unmanaged or mocked runtime path: ${forbidden}`,
    );
  }
}

const orderedPhases = [
  "npm ci",
  "npm run infra:floci",
  "npm run db:migrate",
  "npm run db:seed",
  "npm run contract",
  "npm run verify:nix",
  "npm run lint",
  "npm run typecheck",
  "npm test",
  "npm run build",
  "npm run verify:static",
  "npm run test:e2e",
  "npm run test:e2e:floci",
];
let previous = -1;
for (const phase of orderedPhases) {
  const position = workflow.indexOf(phase);
  if (position < 0) continue;
  if (position < previous) failures.push(`CI phases are out of order around ${phase}`);
  previous = position;
}

if (!flake.includes("FLOCI_AZ_SERVICES_SQL_DATA_PLANE_PROVIDER=managed")) {
  failures.push("The Nix-owned Floci launcher must force the managed SQL data plane.");
}
if (!flake.includes("sql-exec")) {
  failures.push("Managed SQL materialization must use the Nix-owned Floci launcher.");
}
if (!flake.includes('--volume "$docker_socket:/var/run/docker.sock"')) {
  failures.push(
    "The Nix-owned Floci launcher must pass the Docker-compatible socket required by real managed services.",
  );
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("Nix/Floci runtime parity contracts passed.");
