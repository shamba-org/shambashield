/**
 * Shared E2E harness: a fresh Postgres database, a seeded API app with
 * stubbed chain servers, and real-XDR chain-event builders. Flows run
 * the actual API routes and worker jobs; only network seams are faked
 * (RPC servers, weather files, anchor adapter, oracle signers).
 */
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  createDb,
  seedFakeData,
  type Database,
  type DbHandle,
} from "@shambashield/db";
import type { CoverPoolClient, PoolState, StellarConfig, TxServer } from "@shambashield/stellar";
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  nativeToScVal,
  Operation,
  TransactionBuilder,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { buildApp } from "../../apps/api/src/build-app.ts";
import type { SessionVerifier } from "../../apps/api/src/plugins/auth.ts";
import { createJwtVerifier } from "../../apps/api/src/services/session.ts";
import { drizzleChainSyncStore } from "../../apps/worker/src/chain/store.ts";
import { runChainSync } from "../../apps/worker/src/jobs/chain-sync.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../packages/db/migrations", import.meta.url),
);

export const E2E_PASSPHRASE = "Test SDF Network ; September 2015";
export const E2E_CONTRACT_ID = Address.contract(new Uint8Array(32).fill(9)).toString();
export const E2E_WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
export const E2E_OPS_EMAIL = "ops@e2e.test";
export const E2E_SESSION_SECRET = "e2e-test-session-secret-32-chars!!";

export interface E2eDatabase {
  db: Database;
  orgId: string;
  userId: string;
  close: () => Promise<void>;
}

export async function createE2eDatabase(label: string): Promise<E2eDatabase> {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run E2E on a non-local Postgres host.");
  }
  const databaseName = `shambashield_e2e_${label}_${process.pid}_${randomBytes(4).toString("hex")}`;
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;

  const adminHandle: DbHandle = createDb(adminUrl.toString());
  await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  const testHandle: DbHandle = createDb(testUrl.toString());
  await migrate(testHandle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  const seed = await seedFakeData(testUrl.toString());
  // The seed account is read-only for the live demo. E2E flows exercise
  // cooperative writes, so this test database needs a writable agent.
  await testHandle.pool.query('UPDATE "users" SET "read_only" = false WHERE "id" = $1', [
    seed.userId,
  ]);
  return {
    db: testHandle.db,
    orgId: seed.orgId,
    userId: seed.userId,
    close: async () => {
      await testHandle.close();
      try {
        await adminHandle.pool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      } finally {
        await adminHandle.close();
      }
    },
  };
}

export function e2eStellarConfig(): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: E2E_PASSPHRASE,
    coverPoolContractId: E2E_CONTRACT_ID,
    usdcSacAddress: null,
  };
}

export function e2ePoolClient(overrides: Partial<PoolState> = {}): Pick<CoverPoolClient, "getPoolState"> {
  return {
    getPoolState: async () => ({
      config: {
        admin: E2E_WALLET,
        capitalProvider: E2E_WALLET,
        pauseGuardian: E2E_WALLET,
        riskChallenger: E2E_WALLET,
        usdc: E2E_WALLET,
        oracleSigners: [],
        oracleThreshold: 2,
        challengeWindowSecs: 172_800n,
        manualGraceSecs: 604_800n,
        enrollmentPaused: false,
        openProposals: 0,
      },
      reservedLiability: 100_0000000n,
      nextBatchId: 8n,
      poolBalance: 1_000_0000000n,
      usdcFrozen: false,
      freeCapital: 900_0000000n,
      ...overrides,
    }),
  };
}

export function e2eTxServer(): TxServer {
  return {
    getAccount: async (accountId: string) => new Account(accountId, "42"),
    prepareTransaction: async (tx: Transaction) => tx,
  };
}

export interface E2eSubmitServer {
  hashes: string[];
  server: {
    sendTransaction: (tx: unknown) => Promise<never>;
    getTransaction: (hash: string) => Promise<never>;
  };
}

export function e2eSubmitServer(hashPrefix = "e"): E2eSubmitServer {
  const hashes: string[] = [];
  let counter = 0;
  return {
    hashes,
    server: {
      sendTransaction: (async () => {
        counter += 1;
        const hash = `${hashPrefix}${counter.toString().padStart(63, "0")}`.slice(0, 64);
        hashes.push(hash);
        return { status: "PENDING", hash };
      }) as never,
      getTransaction: (async (hash: string) => ({ status: "SUCCESS", ledger: 100, hash })) as never,
    },
  };
}

export interface E2eApp {
  app: ReturnType<typeof buildApp>;
  adminAuth: { authorization: string };
  opsAuth: { authorization: string };
}

/**
 * API app with the production JWT verifier plus bootstrap tokens.
 * Flows log in for real and continue on the minted session token;
 * the bootstrap tokens only open the ops invite route.
 */
export async function buildE2eApp(
  db: Database,
  seed: { orgId: string; userId: string },
  submitter: E2eSubmitServer = e2eSubmitServer(),
): Promise<E2eApp> {
  const jwt = createJwtVerifier(E2E_SESSION_SECRET);
  const verifier: SessionVerifier = {
    verify: async (token: string) => {
      const session = await jwt.verify(token);
      if (session) {
        return session;
      }
      if (token === "admin-token") {
        return { userId: seed.userId, email: "demo-agent@shambashield.test" };
      }
      if (token === "ops-token") {
        return { userId: seed.userId, email: E2E_OPS_EMAIL };
      }
      return null;
    },
  };
  const app = buildApp({
    logger: false,
    db,
    network: "testnet",
    stellar: e2eStellarConfig(),
    sessionSecret: E2E_SESSION_SECRET,
    chainServers: {
      txServer: e2eTxServer(),
      submitServer: submitter.server,
      poolClient: e2ePoolClient(),
    },
    verifier,
    opsAdminEmails: [E2E_OPS_EMAIL],
  });
  await app.ready();
  return {
    app,
    adminAuth: { authorization: "Bearer admin-token" },
    opsAuth: { authorization: "Bearer ops-token" },
  };
}

/** Offline-signed envelope accepted by the submit fakes. */
export function e2eSignedXdr(): string {
  const source = Keypair.random();
  const tx = new TransactionBuilder(new Account(source.publicKey(), "7"), {
    fee: BASE_FEE,
    networkPassphrase: E2E_PASSPHRASE,
  })
    .addOperation(
      Operation.payment({ destination: E2E_WALLET, asset: Asset.native(), amount: "1" }),
    )
    .setTimeout(60)
    .build();
  tx.sign(source);
  return tx.toXDR();
}

export function e2eTopic(name: string): xdr.ScVal[] {
  return [nativeToScVal(name, { type: "symbol" }), nativeToScVal(1, { type: "u32" })];
}

export function e2eMapValue(entries: Record<string, xdr.ScVal>): xdr.ScVal {
  return new xdr.ScValMap(
    Object.entries(entries)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(
        ([key, val]) =>
          new xdr.ScMapEntry({ key: nativeToScVal(key, { type: "symbol" }), val }),
      ),
  );
}

export interface E2eChainEvent {
  ledger: number;
  topic: xdr.ScVal[];
  value: xdr.ScVal;
  txHash: string;
}

/** Push raw chain events through the real sync loop into the database. */
export async function e2eSyncEvents(
  db: Database,
  events: E2eChainEvent[],
  startLedger = 90,
): Promise<{ handled: number; skipped: number }> {
  const store = drizzleChainSyncStore(db);
  const server = {
    getLatestLedger: async () => ({ sequence: startLedger + 100 }) as never,
    getEvents: async () =>
      ({
        events: events.map((event, index) => ({
          type: "contract",
          ledger: event.ledger,
          ledgerClosedAt: "2027-06-02T00:00:00Z",
          contractId: E2E_CONTRACT_ID,
          id: `0000000${event.ledger}-000000000${index + 1}`,
          pagingToken: `e2e-${event.ledger}-${index}`,
          inSuccessfulContractCall: true,
          topic: event.topic,
          value: event.value,
          txHash: event.txHash,
        })),
        latestLedger: Math.max(startLedger, ...events.map((event) => event.ledger)),
        cursor: `e2e-cursor-${Date.now()}`,
        oldestLedger: 1,
      }) as never,
  };
  const result = await runChainSync({
    store,
    server,
    network: "testnet",
    contractId: E2E_CONTRACT_ID,
    startLedger,
  });
  return { handled: result.handled, skipped: result.skipped };
}
