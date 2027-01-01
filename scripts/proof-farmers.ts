#!/usr/bin/env tsx
/**
 * Provision Testnet farmer wallets for a live proof run.
 *
 * Generates fresh wallets, funds them with friendbot XLM, and adds a
 * trustline to the proof SHUSD asset. Claim payouts are SAC transfers,
 * so a farmer wallet without a trustline cannot be paid.
 *
 * Output: <outDir>/proof-farmers-cell1.csv, proof-farmers-cell2.csv, and
 * farmer-keys.json (TESTNET-ONLY secrets; never commit this directory).
 *
 * Usage: pnpm tsx scripts/proof-farmers.ts --out ./proof-local
 */
import { mkdir, writeFile } from "node:fs/promises";
import { Asset, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const HORIZON_URL = "https://horizon-testnet.stellar.org";
const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
const SHUSD_ISSUER = "GBRQNP7DNOC7MCW6YGECCNEOXSC3O5RWZVXCXMIEUDXLOYJQO6FGHWXF";

const NAMES = [
  "Amina Wanjala", "Baraka Otieno", "Chebet Kimani", "Dalila Mwangi", "Eliud Karanja",
  "Faith Nyambura", "Gideon Kiprop", "Halima Said", "Ibrahim Juma", "Joyce Achieng",
];

interface ProofFarmer {
  ref: string;
  name: string;
  phone: string;
  lat: string;
  lon: string;
  keypair: Keypair;
}

function parseOutDir(argv: readonly string[]): string {
  const flag = argv.indexOf("--out");
  const value = flag === -1 ? undefined : argv[flag + 1];
  if (!value) {
    throw new Error("Missing required --out <directory>.");
  }
  return value;
}

async function friendbotFund(publicKey: string): Promise<void> {
  const response = await fetch(`https://friendbot.stellar.org/?addr=${publicKey}`);
  if (!response.ok) {
    throw new Error(`friendbot failed for ${publicKey}: ${response.status}`);
  }
}

async function addTrustline(server: Horizon.Server, keypair: Keypair): Promise<void> {
  const account = await server.loadAccount(keypair.publicKey());
  const tx = new TransactionBuilder(account, {
    fee: "100",
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.changeTrust({ asset: new Asset("SHUSD", SHUSD_ISSUER) }))
    .setTimeout(60)
    .build();
  tx.sign(keypair);
  const result = await server.submitTransaction(tx);
  if (!result.successful) {
    throw new Error(`changeTrust failed for ${keypair.publicKey()}`);
  }
}

async function hasTrustline(server: Horizon.Server, publicKey: string): Promise<boolean> {
  const account = await server.loadAccount(publicKey);
  return account.balances.some(
    (entry) =>
      "asset_code" in entry && entry.asset_code === "SHUSD" && entry.asset_issuer === SHUSD_ISSUER,
  );
}

function toCsv(farmers: readonly ProofFarmer[]): string {
  const header =
    "external_ref,full_name,phone,lat,lon,payout_address,payout_provider,consent_version,consent_language,consent_method,consent_captured_at";
  const rows = farmers.map((farmer, index) =>
    [
      farmer.ref,
      farmer.name,
      farmer.phone,
      farmer.lat,
      farmer.lon,
      farmer.keypair.publicKey(),
      "demo-wallet",
      "v1",
      "en",
      index % 2 === 0 ? "oral" : "written",
      "2026-12-01T09:00:00Z",
    ].join(","),
  );
  return `${header}\n${rows.join("\n")}\n`;
}

async function main(): Promise<void> {
  const outDir = parseOutDir(process.argv.slice(2));
  await mkdir(outDir, { recursive: true });
  const server = new Horizon.Server(HORIZON_URL);
  const farmers: ProofFarmer[] = NAMES.map((name, index) => {
    const cell = index < 5 ? 1 : 2;
    const slot = index % 5;
    return {
      ref: `PROOF-${cell}0${slot + 1}`,
      name,
      phone: `+25470000${cell}0${slot + 1}`,
      lat: cell === 1 ? `1.52${slot}0` : `1.56${slot}0`,
      lon: `37.24${slot}0`,
      keypair: Keypair.random(),
    };
  });
  for (const farmer of farmers) {
    await friendbotFund(farmer.keypair.publicKey());
    for (let attempt = 0; attempt < 30; attempt += 1) {
      try {
        if (await hasTrustline(server, farmer.keypair.publicKey())) {
          break;
        }
        await addTrustline(server, farmer.keypair);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
    if (!(await hasTrustline(server, farmer.keypair.publicKey()))) {
      throw new Error(`trustline missing for ${farmer.ref} ${farmer.keypair.publicKey()}`);
    }
    console.log(`ready ${farmer.ref} ${farmer.keypair.publicKey()}`);
  }
  await writeFile(`${outDir}/proof-farmers-cell1.csv`, toCsv(farmers.slice(0, 5)), "utf8");
  await writeFile(`${outDir}/proof-farmers-cell2.csv`, toCsv(farmers.slice(5)), "utf8");
  const keys: Record<string, string> = {};
  for (const farmer of farmers) {
    keys[farmer.ref] = farmer.keypair.secret();
  }
  await writeFile(`${outDir}/farmer-keys.json`, `${JSON.stringify(keys, null, 2)}\n`, "utf8");
  console.log(`wrote ${outDir}/proof-farmers-cell{1,2}.csv and farmer-keys.json`);
}

await main();
