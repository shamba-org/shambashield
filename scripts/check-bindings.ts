/**
 * Bindings drift check: the hand-written TypeScript builders and event
 * parsers must cover exactly the contract's spec interface.
 *
 * Usage: pnpm contracts:check-bindings (after the Wasm build).
 *
 * Functions implemented as wallet/keeper builders live in
 * packages/stellar/src/tx; admin functions driven from the Stellar CLI
 * are marked cli-only. When the contract adds, removes, or renames a
 * function or event, update EXPECTED below deliberately alongside the
 * TypeScript side.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WASM = join(
  ROOT,
  "packages/contracts/target/wasm32v1-none/release/cover_pool.wasm",
);
const TX_DIR = join(ROOT, "packages/stellar/src/tx");
const EVENTS_FILE = join(ROOT, "packages/stellar/src/events/parse.ts");

type FunctionKind = "builder" | "cli";

const EXPECTED_FUNCTIONS: Record<string, FunctionKind> = {
  claim: "builder",
  __constructor: "cli",
  create_batch: "builder",
  resolve_batch: "builder",
  finalize_batch: "builder",
  deposit_capital: "cli",
  pause_enrollment: "cli",
  propose_observation: "builder",
  register_cooperative: "cli",
  challenge_observation: "builder",
  rotate_oracle_signers: "cli",
  withdraw_free_capital: "cli",
};

function fail(message: string): never {
  console.error(`bindings check failed: ${message}`);
  process.exit(1);
}

function diffReport(label: string, missing: string[], extra: string[]): string {
  const lines = [`${label} mismatch.`];
  if (missing.length > 0) {
    lines.push(`  missing from TypeScript: ${missing.sort().join(", ")}`);
  }
  if (extra.length > 0) {
    lines.push(`  extra in TypeScript: ${extra.sort().join(", ")}`);
  }
  return lines.join("\n");
}

if (!existsSync(WASM)) {
  fail(`Wasm not found at ${WASM}. Run the contract build first.`);
}

let spec: string;
try {
  spec = execFileSync(
    "stellar",
    ["contract", "info", "interface", "--wasm", WASM],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
} catch (error) {
  fail(`stellar contract info failed: ${(error as Error).message}`);
}

const specFunctions = new Set<string>();
for (const match of spec.matchAll(/^\s*fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm)) {
  specFunctions.add(match[1] as string);
}
const specEvents = new Set<string>();
for (const match of spec.matchAll(/contractevent\(topics\s*=\s*\["([^"]+)"\]/g)) {
  specEvents.add(match[1] as string);
}
if (specFunctions.size === 0) {
  fail("parsed zero functions from the contract spec.");
}

const expectedFunctionNames = new Set(Object.keys(EXPECTED_FUNCTIONS));
const missingFunctions = [...specFunctions].filter((name) => !expectedFunctionNames.has(name));
const staleFunctions = [...expectedFunctionNames].filter((name) => !specFunctions.has(name));
if (missingFunctions.length > 0 || staleFunctions.length > 0) {
  fail(
    `${diffReport("contract function", missingFunctions, staleFunctions)}\n` +
      "Update EXPECTED_FUNCTIONS in scripts/check-bindings.ts with the contract change.",
  );
}

const builtFunctions = new Set<string>();
for (const file of readdirSync(TX_DIR).filter((name) => name.endsWith(".ts"))) {
  const source = readFileSync(join(TX_DIR, file), "utf8");
  for (const match of source.matchAll(/functionName:\s*"([^"]+)"/g)) {
    builtFunctions.add(match[1] as string);
  }
}
const expectedBuilders = Object.entries(EXPECTED_FUNCTIONS)
  .filter(([, kind]) => kind === "builder")
  .map(([name]) => name);
const missingBuilders = expectedBuilders.filter((name) => !builtFunctions.has(name));
const extraBuilders = [...builtFunctions].filter(
  (name) => !expectedFunctionNames.has(name),
);
if (missingBuilders.length > 0 || extraBuilders.length > 0) {
  fail(diffReport("tx builder", missingBuilders, extraBuilders));
}

const eventsSource = readFileSync(EVENTS_FILE, "utf8");
const knownBlock = eventsSource.match(/KNOWN_EVENTS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
if (!knownBlock) {
  fail("could not find KNOWN_EVENTS in the TypeScript event parser.");
}
const knownEvents = new Set<string>();
for (const match of (knownBlock[1] as string).matchAll(/"([^"]+)"/g)) {
  knownEvents.add(match[1] as string);
}
const missingEvents = [...specEvents].filter((name) => !knownEvents.has(name));
const extraEvents = [...knownEvents].filter((name) => !specEvents.has(name));
if (missingEvents.length > 0 || extraEvents.length > 0) {
  fail(diffReport("contract event", missingEvents, extraEvents));
}

// Print the covered surface so reviews see the whole contract shape.
console.log(
  `bindings check passed: ${specFunctions.size} functions (${expectedBuilders.length} builders, ${specFunctions.size - expectedBuilders.length} cli-only), ${specEvents.size} events.`,
);
