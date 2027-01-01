#!/usr/bin/env tsx
/**
 * Read-only check of the completed Phase 0 Testnet proof on the
 * archived original contract (testnet-phase0-proof.json).
 *
 * Verifies every proof transaction on Stellar Testnet, reads the pool
 * state and both proof batches from the CoverPool contract, and checks
 * the admin account's 2-of-3 multisig signers and thresholds.
 *
 * Needs no keys, no database, and no local services. Uses the public
 * Testnet RPC and Horizon endpoints by default. Set STELLAR_RPC_URL or
 * HORIZON_URL to override them.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Horizon, rpc } from "@stellar/stellar-sdk";
import { CoverPoolClient } from "../packages/stellar/src/contract-client.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = process.env["STELLAR_RPC_URL"] ?? "https://soroban-testnet.stellar.org";
const HORIZON_URL = process.env["HORIZON_URL"] ?? "https://horizon-testnet.stellar.org";

const PROOF_TXS: readonly { label: string; hash: string }[] = [
  {
    label: "pool deploy",
    hash: "74507f74efe1653d0f385682172a805c7a39d19b18bef1403f9cfbe14553853e",
  },
  {
    label: "pool init",
    hash: "e10ab3f8fcb60b885e0a63a3bce852a3e33c003218b78f8b744884aba71cf20a",
  },
  {
    label: "pool funding",
    hash: "77b00ed4a08c50c85b876cedbd4916c408522beabecca7d6a4ae36b620490cc7",
  },
  {
    label: "cooperative registration",
    hash: "8b25bf61e029fbf7537dbfedae459af927c4c5ee1c0c2243698cd9260d496363",
  },
  {
    label: "admin multisig setup",
    hash: "88a967b1b39d12b815ac37ba37d15c2c2b44f8c32f474e8a297bc7d737353043",
  },
  {
    label: "drought batch register",
    hash: "0b202f20adb7aad7d02a8bd4a452ea5a015303c0c2edebd55dac8adfc0642303",
  },
  {
    label: "drought batch proposal",
    hash: "14ceea853c71a31e17edc60db8fcdb36a0c50116c10bbd95b063d444cffbde45",
  },
  {
    label: "drought batch finalize",
    hash: "5ae149d0b3f3378f1bf3e18758e35d0607ba6911865c5293531d12a41953cf84",
  },
  {
    label: "normal batch register",
    hash: "86aedbb9c518b03e4388a5f29f9ac325f468d51dcd0b2e0a9459df5980c8d6a2",
  },
  {
    label: "normal batch proposal",
    hash: "8176f9f237c89e4ed1d636e5705c235e8e69695a54244b14d01a0a47a5a01ece",
  },
  {
    label: "normal batch finalize",
    hash: "383bf15575596418b61b942e10bcaa870b8b36e4172426a71fc1b02ad37ab232",
  },
  {
    label: "claim 1",
    hash: "507a7d4d4fd5c1bb36a159b4b3a2af433cab6b7f1ec5fac1b619539ece34967c",
  },
  {
    label: "claim 2",
    hash: "e73926b005fa0c4b9709d53ffb38802a314c0ce9933f151ba49af38b9d626d03",
  },
  {
    label: "claim 3",
    hash: "f2958111ee7d4f3ca8b4186cc6cfcdaccb1c819882c3af55984c2cecf7e101e8",
  },
  {
    label: "claim 4",
    hash: "c9544f47bd7054b1a1c8f5cfcf53eb01db51662bf4e8515d688375eb83ecc926",
  },
  {
    label: "claim 5",
    hash: "4fd6183458d140c399bb46b9c97c90bc24aa0cdc50059cf27b641851e78ef3d9",
  },
];

interface DeploymentRecord {
  status: string;
  contract_id: string;
  usdc_sac_address: string;
  roles: {
    admin: string;
    admin_signers: string[];
    capital_provider: string;
    pause_guardian: string;
    risk_challenger: string;
    oracle_signers: string[];
  };
}

function fail(message: string): never {
  console.error(`verify-proof: FAIL: ${message}`);
  process.exit(1);
}

function check(name: string, actual: unknown, expected: unknown): void {
  const left = String(actual);
  const right = String(expected);
  if (left !== right) {
    fail(`${name} is ${left}, expected ${right}`);
  }
  console.log(`verify-proof: ok: ${name} = ${left}`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getTransactionWithRetry(
  server: rpc.Server,
  label: string,
  hash: string,
): Promise<rpc.Api.GetSuccessfulTransactionResponse> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const tx = await server.getTransaction(hash);
      if (tx.status === "SUCCESS") {
        return tx;
      }
      lastError = new Error(`${label} status is ${tx.status}`);
      if (tx.status === "FAILED") {
        break;
      }
    } catch (error) {
      lastError = error;
    }
    await sleep(500 * attempt);
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  fail(`${label} (${hash}) is not confirmed on Testnet: ${detail}`);
}

const record = JSON.parse(
  readFileSync(join(ROOT, "packages/contracts/deployments/testnet-phase0-proof.json"), "utf8"),
) as DeploymentRecord;
if (record.status !== "deployed") fail("deployment record is not marked deployed");

const server = new rpc.Server(RPC_URL);
const seen = new Set<string>();
for (const tx of PROOF_TXS) {
  if (!/^[0-9a-f]{64}$/.test(tx.hash)) fail(`${tx.label} hash is not valid hex`);
  if (seen.has(tx.hash)) fail(`${tx.label} hash is duplicated`);
  seen.add(tx.hash);
  const result = await getTransactionWithRetry(server, tx.label, tx.hash);
  console.log(
    `verify-proof: ok: tx ${tx.label} (${tx.hash.slice(0, 8)}...) succeeded at ledger ${result.ledger}`,
  );
}
check("proof transactions confirmed", PROOF_TXS.length, 16);

const client = new CoverPoolClient({
  network: "testnet",
  rpcUrl: RPC_URL,
  networkPassphrase: "Test SDF Network ; September 2015",
  coverPoolContractId: record.contract_id,
  usdcSacAddress: record.usdc_sac_address,
});

const state = await client.getPoolState();
check("contract id", client.requireContractId(), record.contract_id);
check("admin", state.config.admin, record.roles.admin);
check("capital provider", state.config.capitalProvider, record.roles.capital_provider);
check("pause guardian", state.config.pauseGuardian, record.roles.pause_guardian);
check("risk challenger", state.config.riskChallenger, record.roles.risk_challenger);
check("usdc token", state.config.usdc, record.usdc_sac_address);
check("oracle threshold", state.config.oracleThreshold, 2);
check(
  "oracle signers",
  [...state.config.oracleSigners].sort().join(","),
  [...record.roles.oracle_signers].sort().join(","),
);
check("challenge window seconds", state.config.challengeWindowSecs, 300n);
check("next batch id", state.nextBatchId, 3n);
check("pool balance stroops", state.poolBalance, 4999500000000n);
check("reserved liability stroops", state.reservedLiability, 0n);
check("usdc frozen", state.usdcFrozen, false);

const drought = await client.getBatch(1n);
if (drought === null) fail("drought batch 1 is missing on chain");
check("drought batch status", drought.status, "Triggered");
check("drought batch rainfall mm x100", drought.proposedRainfallMmX100, 4000);
check("drought batch threshold mm x100", drought.thresholdMmX100, 8000);
check("drought batch enrollment count", drought.enrollmentCount, 5);
check("drought batch payout stroops", drought.payoutAmount, 100000000n);
check("drought batch liability stroops", drought.liability, 500000000n);
check("drought batch paid stroops", drought.paidAmount, 500000000n);
check("drought batch merkle root", drought.merkleRoot, "0cd1b3cc14a319681bb065d98c07df6f2034ee7d44ea2b2b0225c4e1e3e1241d");
if (drought.proposedAt === null || drought.challengeDeadline === null || drought.resolvedAt === null) {
  fail("drought batch is missing proposal or resolution timestamps");
}
if (drought.challengeDeadline !== drought.proposedAt + 300n) {
  fail("drought batch challenge deadline is not 300 seconds after proposal");
}
if (drought.resolvedAt <= drought.challengeDeadline) {
  fail("drought batch resolved before its challenge deadline");
}
check(
  "drought batch paid equals enrollment x payout",
  drought.paidAmount,
  drought.payoutAmount * BigInt(drought.enrollmentCount),
);

const normal = await client.getBatch(2n);
if (normal === null) fail("normal batch 2 is missing on chain");
check("normal batch status", normal.status, "Expired");
check("normal batch rainfall mm x100", normal.proposedRainfallMmX100, 12000);
check("normal batch threshold mm x100", normal.thresholdMmX100, 8000);
check("normal batch enrollment count", normal.enrollmentCount, 5);
check("normal batch payout stroops", normal.payoutAmount, 100000000n);
check("normal batch liability stroops", normal.liability, 500000000n);
check("normal batch paid stroops", normal.paidAmount, 0n);
check("normal batch merkle root", normal.merkleRoot, "732b57753efd3dacc4a24e091430004e7e9115175df5a36b72b03dffc445e4b6");

const horizon = new Horizon.Server(HORIZON_URL);
const adminAccount = await horizon.loadAccount(record.roles.admin);
const adminSigners = adminAccount.signers.filter((signer) => signer.weight > 0);
check(
  "admin signers",
  adminSigners.map((signer) => signer.key).sort().join(","),
  [...record.roles.admin_signers].sort().join(","),
);
check(
  "admin signer weight",
  adminSigners.reduce((sum, signer) => sum + signer.weight, 0),
  record.roles.admin_signers.length,
);
if (
  adminAccount.thresholds.low_threshold < 2 ||
  adminAccount.thresholds.med_threshold < 2 ||
  adminAccount.thresholds.high_threshold < 2
) {
  fail("admin thresholds must require two signatures");
}
console.log(
  `verify-proof: ok: admin thresholds = low ${adminAccount.thresholds.low_threshold} / med ${adminAccount.thresholds.med_threshold} / high ${adminAccount.thresholds.high_threshold}`,
);

console.log(
  "verify-proof: PASS: 16 proof transactions succeeded; pool balance, batches, and admin multisig match docs/phase-0-proof.md",
);
