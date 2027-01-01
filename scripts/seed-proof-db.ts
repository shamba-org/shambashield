#!/usr/bin/env tsx
/**
 * Idempotent demo seed for the current Testnet deployment.
 *
 * Loads the fixed fake demo rows from scripts/fixtures/phase0-proof-seed.json.
 * The fixture mirrors the current live Testnet demo contract. The archived
 * Phase 0 proof seed for the old contract is in
 * scripts/fixtures/phase0-proof-seed.archived-old-contract.json.
 * It replaces farmer PII with values encrypted under the current
 * PII_ENCRYPTION_KEY and PHONE_HASH_KEY, so the deployed API can decrypt or
 * match them. Use the same keys that the API project uses.
 *
 * Required environment:
 *   STELLAR_NETWORK=testnet or local, DATABASE_URL, PII_ENCRYPTION_KEY (64 hex),
 *   PHONE_HASH_KEY (64 hex)
 * Optional:
 *   DATABASE_URL_UNPOOLED (used first if present, for direct Neon access)
 *   ALLOW_LEGACY_DELETE=true (explicit opt-in to delete archived proof rows)
 *
 * Never run this against a Mainnet database or with real farmer data.
 */
import { createCipheriv, createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDb } from "../packages/db/src/client.ts";

type Row = Record<string, unknown>;

interface ProofSeedFixture {
  organizations: Row[];
  users: Row[];
  org_members: Row[];
  farmers: Row[];
  consents: Row[];
  farmer_payout_accounts: Row[];
  cover_batches: Row[];
  enrollments: Row[];
  oracle_proposals: Row[];
  batch_resolutions: Row[];
  claims: Row[];
  chain_cursor: Row[];
}

function requireKey(name: string): Buffer {
  const raw = process.env[name]?.trim();
  if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(`${name} must be set to 64 hexadecimal characters.`);
  }
  return Buffer.from(raw, "hex");
}

const piiKey = requireKey("PII_ENCRYPTION_KEY");
const phoneKey = requireKey("PHONE_HASH_KEY");

function encryptPii(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", piiKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

function hashPhone(phone: string): string {
  return createHmac("sha256", phoneKey).update(phone.trim()).digest("hex");
}

function jsonColumn(value: unknown): string {
  return JSON.stringify(value ?? []);
}

async function upsert(
  client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
  table: string,
  rows: Row[],
  conflictColumns: string[],
): Promise<number> {
  if (rows.length === 0) {
    return 0;
  }
  const columns = Object.keys(rows[0]!);
  const quotedColumns = columns.map((column) => `"${column}"`).join(", ");
  const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
  const conflict = conflictColumns.map((column) => `"${column}"`).join(", ");
  const updates = columns
    .filter((column) => !conflictColumns.includes(column))
    .map((column) => `"${column}" = EXCLUDED."${column}"`)
    .join(", ");
  const sql = `INSERT INTO "${table}" (${quotedColumns}) VALUES (${placeholders}) ON CONFLICT (${conflict}) ${updates ? `DO UPDATE SET ${updates}` : "DO NOTHING"}`;
  for (const row of rows) {
    await client.query(sql, columns.map((column) => row[column]));
  }
  return rows.length;
}

const connectionString = process.env["DATABASE_URL_UNPOOLED"] ?? process.env["DATABASE_URL"];
if (!connectionString) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}
const seedNetwork = (process.env["STELLAR_NETWORK"] ?? "").trim().toLowerCase();
if (seedNetwork !== "testnet" && seedNetwork !== "local") {
  console.error("Refusing to seed: set STELLAR_NETWORK to testnet or local.");
  process.exit(1);
}

const fixturePath = fileURLToPath(new URL("./fixtures/phase0-proof-seed.json", import.meta.url));
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as ProofSeedFixture;

const farmerRows = fixture.farmers.map((row, index) => {
  const number = index + 1;
  const name = `Proof Farmer ${number}`;
  const phone = `+2547000${String(number).padStart(5, "0")}`;
  return {
    ...row,
    full_name_enc: encryptPii(name),
    phone_enc: encryptPii(phone),
    phone_hash: hashPhone(phone),
  };
});

const enrollmentRows = fixture.enrollments.map((row) => ({
  ...row,
  merkle_proof: jsonColumn(row["merkle_proof"]),
}));

const proposalRows = fixture.oracle_proposals.map((row) => ({
  ...row,
  signatures: jsonColumn(row["signatures"]),
}));

const LEGACY_BATCH_IDS = [
  "af591889-9dd4-4e86-b475-00ba689f1456",
  "fdf73493-b5ed-47c7-99a0-fb88ef6dab4b",
  // Phase 0 proof batches on the archived old contract.
  "01a2cf01-f974-7adb-99b8-e2abd6c90b59",
  "01a2cf02-1254-7648-a350-e3c6349a62ac",
];
const ARCHIVED_PROOF_CONTRACT_ID = "CDML4PELBBVCKC7V2WI6IFMD7WG4QE3ZOS7GZPSQJD77IXJSWWTNSMHX";

const handle = createDb(connectionString);
const client = await handle.pool.connect();
try {
  await client.query("BEGIN");
  if (process.env["ALLOW_LEGACY_DELETE"] === "true") {
    for (const legacyId of LEGACY_BATCH_IDS) {
      await client.query(
        'DELETE FROM "cashout_requests" WHERE "claim_id" IN (SELECT "id" FROM "claims" WHERE "batch_id" = $1)',
        [legacyId],
      );
      for (const table of ["claims", "enrollments", "oracle_proposals", "batch_resolutions"]) {
        await client.query(`DELETE FROM "${table}" WHERE "batch_id" = $1`, [legacyId]);
      }
      await client.query('DELETE FROM "cover_batches" WHERE "id" = $1', [legacyId]);
    }
    await client.query('DELETE FROM "chain_cursor" WHERE "contract_id" = $1', [
      ARCHIVED_PROOF_CONTRACT_ID,
    ]);
  }
  const counts: Record<string, number> = {};
  counts.organizations = await upsert(client, "organizations", fixture.organizations, ["id"]);
  counts.users = await upsert(client, "users", fixture.users, ["id"]);
  counts.org_members = await upsert(client, "org_members", fixture.org_members, ["id"]);
  counts.farmers = await upsert(client, "farmers", farmerRows, ["id"]);
  counts.consents = await upsert(client, "consents", fixture.consents ?? [], ["id"]);
  counts.farmer_payout_accounts = await upsert(
    client,
    "farmer_payout_accounts",
    fixture.farmer_payout_accounts ?? [],
    ["id"],
  );
  counts.cover_batches = await upsert(client, "cover_batches", fixture.cover_batches, ["id"]);
  counts.enrollments = await upsert(client, "enrollments", enrollmentRows, ["id"]);
  counts.oracle_proposals = await upsert(client, "oracle_proposals", proposalRows, ["id"]);
  counts.batch_resolutions = await upsert(client, "batch_resolutions", fixture.batch_resolutions, ["id"]);
  counts.claims = await upsert(client, "claims", fixture.claims, ["id"]);
  counts.chain_cursor = await upsert(client, "chain_cursor", fixture.chain_cursor, ["network", "contract_id"]);

  const demoUser = fixture.users[0];
  if (!demoUser || typeof demoUser["id"] !== "string") {
    throw new Error("Proof fixture has no demo user.");
  }
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let demoCode = "";
  for (let index = 0; index < 12; index += 1) {
    demoCode += alphabet[randomInt(alphabet.length)];
  }
  const codeHash = createHash("sha256").update(demoCode, "utf8").digest("hex");
  await client.query(
    'INSERT INTO "auth_codes" ("id", "user_id", "code_hash", "expires_at") VALUES ($1, $2, $3, $4)',
    [randomUUID(), demoUser["id"], codeHash, new Date(Date.now() + 24 * 3_600_000)],
  );

  await client.query("COMMIT");
  console.log(JSON.stringify({ seeded: true, counts }));
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await handle.close();
}
