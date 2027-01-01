/**
 * Focused check for the worker deployment setup.
 *
 * CI has Docker, so it also runs real Compose parsing and Caddy validation
 * with the same image that the Compose file uses. Local runs keep the static
 * checks and use a local caddy binary when one is available.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseWorkerEnv } from "../apps/worker/src/env.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const COMPOSE_FILE = join(ROOT, "deploy/worker/compose.yaml");
const CADDY_FILE = join(ROOT, "deploy/worker/Caddyfile");
const ENV_EXAMPLE = join(ROOT, "deploy/worker/worker.env.example");
const DEPLOY_SCRIPT = join(ROOT, "scripts/deploy-worker.sh");

function fail(message: string): never {
  console.error(`worker deploy check failed: ${message}`);
  process.exit(1);
}

function expect(condition: boolean, message: string): void {
  if (!condition) {
    fail(message);
  }
}

function read(path: string): string {
  expect(existsSync(path), `missing file ${path}`);
  return readFileSync(path, "utf8");
}

function commandAvailable(command: string, args: string[]): boolean {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: "ignore",
    env: process.env,
  });
  return !result.error && result.status === 0;
}

function runOrFail(
  label: string,
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): void {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env,
  });
  if (result.error) {
    fail(`${label} could not start: ${result.error.message}`);
  }
  if (result.status !== 0) {
    fail(`${label} failed with exit code ${result.status}`);
  }
}

function parseEnvTemplate(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    const separator = line.indexOf("=");
    expect(separator > 0, `worker.env.example:${index + 1} is not KEY=VALUE`);
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    expect(/^[A-Z0-9_]+$/.test(key), `worker.env.example:${index + 1} has an invalid key`);
    if (value.length >= 2 && (value.startsWith('"') || value.startsWith("'"))) {
      if (value.endsWith(value[0]!)) {
        value = value.slice(1, -1);
      }
    }
    values[key] = value;
  }
  return values;
}

const compose = read(COMPOSE_FILE);
const caddyfile = read(CADDY_FILE);
const envExample = read(ENV_EXAMPLE);
const deployScript = read(DEPLOY_SCRIPT);

// 1. Deploy script syntax and its link to the deployment files.
runOrFail("deploy-worker.sh syntax check", "bash", ["-n", DEPLOY_SCRIPT]);
expect(
  deployScript.includes("deploy/worker/compose.yaml"),
  "deploy-worker.sh must reference deploy/worker/compose.yaml",
);
expect(
  deployScript.includes("deploy/worker/worker.env"),
  "deploy-worker.sh must reference deploy/worker/worker.env",
);

// 2. Env template must parse with the real worker env parser and contain every
// key that the deploy script requires.
const templateValues = parseEnvTemplate(envExample);
try {
  parseWorkerEnv(templateValues);
} catch (error) {
  fail(
    `worker.env.example does not parse with parseWorkerEnv: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
}
const requiredBlock = deployScript.match(/required = \[([\s\S]*?)\]/);
expect(requiredBlock !== null, "deploy-worker.sh has no required env key list");
const requiredKeys = [...requiredBlock![1]!.matchAll(/["']([A-Z0-9_]+)["']/g)].map(
  (match) => match[1]!,
);
expect(requiredKeys.length > 0, "deploy-worker.sh required env key list is empty");
for (const key of requiredKeys) {
  expect(key in templateValues, `worker.env.example is missing deploy-required key ${key}`);
}
for (const key of [
  "NODE_ENV",
  "WEATHER_SNAPSHOT_DIR",
  "WORKER_HTTP_HOST",
  "WORKER_HTTP_PORT",
]) {
  expect(
    !(key in templateValues),
    `worker.env.example must not duplicate Compose-owned value ${key}`,
  );
}

// 3. Compose invariants and, when Docker is available, real Compose parsing.
const serviceParts = compose.split(/\n  caddy:\s*\n/);
const workerBlock = serviceParts[0] ?? "";
const caddyBlock = serviceParts[1] ?? "";
expect(/^\s{2}worker:\s*$/m.test(workerBlock), "compose.yaml must define a worker service");
expect(/^\s{2}caddy:\s*$/m.test(compose), "compose.yaml must define a caddy service");
expect(serviceParts.length === 2, "compose.yaml caddy service must follow the worker service");
expect(
  /dockerfile:\s*Dockerfile\.worker/.test(workerBlock),
  "worker service must build Dockerfile.worker",
);
expect(
  /env_file:\s*\n\s*-\s*\$\{WORKER_ENV_FILE:-worker\.env\}/.test(workerBlock),
  "worker service must load WORKER_ENV_FILE, defaulting to worker.env",
);
expect(/init:\s*true/.test(workerBlock), "worker service must use init for signal handling");
expect(
  /stop_grace_period:\s*45s/.test(workerBlock),
  "worker service must allow 45s for graceful shutdown",
);
expect(
  !/^\s{4}ports:\s*$/m.test(workerBlock),
  "worker service must not publish ports directly",
);
expect(
  /expose:\s*\n\s*-\s*"3002"/.test(workerBlock),
  "worker service must expose only internal port 3002",
);
expect(
  /WORKER_HTTP_HOST:\s*0\.0\.0\.0/.test(workerBlock),
  "worker service must bind WORKER_HTTP_HOST=0.0.0.0 inside the container",
);
expect(
  /weather_snapshots:\/app\/snapshots\/weather/.test(workerBlock),
  "worker service must mount the persistent weather snapshot volume",
);
expect(
  /depends_on:\s*\n\s*worker:\s*\n\s*condition:\s*service_healthy/.test(caddyBlock),
  "caddy must wait for the worker health check",
);
for (const port of ['"80:80"', '"443:443"', '"443:443/udp"']) {
  expect(caddyBlock.includes(port), `caddy must publish ${port}`);
}
expect(
  /\.\/Caddyfile:\/etc\/caddy\/Caddyfile:ro/.test(caddyBlock),
  "caddy must mount deploy/worker/Caddyfile read-only",
);

const caddyImage = compose.match(/image:\s*(caddy:\S+)/)?.[1];
expect(caddyImage !== undefined, "compose.yaml must pin a Caddy image");
const hasDockerCompose = commandAvailable("docker", ["compose", "version"]);
const requireDocker = process.env["CI"] === "true";
if (hasDockerCompose) {
  runOrFail(
    "docker compose config",
    "docker",
    [
      "compose",
      "--env-file",
      ENV_EXAMPLE,
      "-f",
      COMPOSE_FILE,
      "config",
      "--quiet",
    ],
    { ...process.env, WORKER_ENV_FILE: ENV_EXAMPLE },
  );
} else if (requireDocker) {
  fail("docker compose is required for this check in CI");
} else {
  console.warn("worker deploy check: docker compose is not available; skipped Compose parser check");
}

// 4. Caddyfile invariants and real Caddy validation.
expect(caddyfile.includes("{$WORKER_PUBLIC_HOST}"), "Caddyfile must use WORKER_PUBLIC_HOST");
expect(caddyfile.includes("admin off"), "Caddyfile must disable the admin API");
expect(caddyfile.includes("@allowed path /health /webhooks/anchor"), "Caddyfile must allow only health and webhook paths");
expect(caddyfile.includes("reverse_proxy worker:3002"), "Caddyfile must proxy to worker:3002");
expect(caddyfile.includes('respond "Not Found" 404'), "Caddyfile must deny unknown paths");
expect(caddyfile.includes("max_size 64KB"), "Caddyfile must limit webhook body size to 64KB");

const localCaddy = process.env["CADDY_BIN"] ?? (commandAvailable("caddy", ["version"]) ? "caddy" : null);
const caddyEnv = { ...process.env, WORKER_PUBLIC_HOST: "worker.test" };
if (localCaddy) {
  runOrFail("Caddyfile validation", localCaddy, [
    "validate",
    "--config",
    CADDY_FILE,
    "--adapter",
    "caddyfile",
  ], caddyEnv);
} else if (hasDockerCompose) {
  runOrFail("Caddyfile validation", "docker", [
    "run",
    "--rm",
    "-v",
    `${CADDY_FILE}:/etc/caddy/Caddyfile:ro`,
    "-e",
    "WORKER_PUBLIC_HOST=worker.test",
    caddyImage!,
    "caddy",
    "validate",
    "--config",
    "/etc/caddy/Caddyfile",
    "--adapter",
    "caddyfile",
  ]);
} else if (requireDocker) {
  fail("caddy or Docker is required for this check in CI");
} else {
  console.warn("worker deploy check: caddy is not available; skipped Caddy parser check");
}

console.log(
  "worker deploy check passed: deploy script, env template, Compose file, and Caddyfile are valid.",
);
