import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  auditLog,
  batchResolutions,
  chainTransactions,
  coverBatches,
  createDb,
  oracleProposals,
  orgMembers,
  seedFakeData,
  users,
  type DbHandle,
} from "@shambashield/db";
import type { StellarConfig, TxServer } from "@shambashield/stellar";
import {
  Account,
  Address,
  Asset,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  type Transaction,
} from "@stellar/stellar-sdk";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/build-app.ts";
import type { SessionVerifier } from "../src/plugins/auth.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const PASSPHRASE = "Test SDF Network ; September 2015";
const CONTRACT_ID = Address.contract(new Uint8Array(32).fill(9)).toString();
const WALLET = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const REASON_HASH = "55".repeat(32);
const EVIDENCE_HASH = "66".repeat(32);

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;
let orgId = "";
let userId = "";
let agentId = "";
let openBatchId = "";
let closedBatchId = "";
let noProposalBatchId = "";
let draftBatchId = "";
let triggeredBatchId = "";

function auth(): { authorization: string } {
  return { authorization: "Bearer admin-token" };
}

function agentAuth(): { authorization: string } {
  return { authorization: "Bearer agent-token" };
}

function signedXdr(): string {
  const source = Keypair.random();
  const tx = new TransactionBuilder(new Account(source.publicKey(), "7"), {
    fee: BASE_FEE,
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(
      Operation.payment({ destination: WALLET, asset: Asset.native(), amount: "1" }),
    )
    .setTimeout(60)
    .build();
  tx.sign(source);
  return tx.toXDR();
}

async function seedBatch(
  db: NonNullable<DbHandle["db"]>,
  overrides: {
    status?: "draft" | "active" | "trigger_proposed" | "triggered";
    onchainBatchId?: bigint | null;
    proposalDeadline?: Date | null;
  },
): Promise<string> {
  const batchId = randomUUID();
  await db.insert(coverBatches).values({
    id: batchId,
    orgId,
    seasonName: "dispute-test",
    gridCellId: "cell-001",
    timezone: "Africa/Nairobi",
    seasonStartTs: new Date("2027-03-01T00:00:00Z"),
    seasonEndTs: new Date("2027-05-31T00:00:00Z"),
    evaluationTs: new Date("2027-06-01T00:00:00Z"),
    thresholdMmX100: 20_000,
    payoutAmountStroops: 25_0000000n,
    premiumStroops: 0n,
    totalLiabilityStroops: 25_0000000n,
    merkleRoot: "33".repeat(32),
    status: overrides.status ?? "active",
    onchainBatchId: overrides.onchainBatchId === undefined ? 7n : overrides.onchainBatchId,
  });
  if (overrides.proposalDeadline !== undefined) {
    await db.insert(oracleProposals).values({
      id: randomUUID(),
      batchId,
      rainfallMmX100: 12_345,
      dataHash: "44".repeat(32),
      observedAt: new Date("2027-06-01T00:00:00Z"),
      signatures: [],
      txHash: "a".repeat(64),
      proposedAt: new Date("2027-06-02T00:00:00Z"),
      challengeDeadline: overrides.proposalDeadline,
      status: "proposed",
    });
  }
  return batchId;
}

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_dispute_test_${process.pid}_${randomBytes(4).toString("hex")}`;

  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;

  adminHandle = createDb(adminUrl.toString());
  await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
  databaseCreated = true;

  testHandle = createDb(testUrl.toString());
  await migrate(testHandle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  const seed = await seedFakeData(testUrl.toString());
  orgId = seed.orgId;
  userId = seed.userId;

  const db = testHandle.db;
  agentId = randomUUID();
  await db.insert(users).values({
    id: agentId,
    email: "agent@shambashield.test",
    name: "Agent",
    status: "active",
  });
  await db.insert(orgMembers).values({
    id: randomUUID(),
    userId: agentId,
    orgId,
    role: "org_agent",
  });

  openBatchId = await seedBatch(db, {
    status: "trigger_proposed",
    onchainBatchId: 7n,
    proposalDeadline: new Date(Date.now() + 24 * 3_600_000),
  });
  closedBatchId = await seedBatch(db, {
    status: "trigger_proposed",
    onchainBatchId: 8n,
    proposalDeadline: new Date(Date.now() - 24 * 3_600_000),
  });
  noProposalBatchId = await seedBatch(db, { status: "active", onchainBatchId: 9n });
  draftBatchId = await seedBatch(db, { status: "draft", onchainBatchId: null });
  triggeredBatchId = await seedBatch(db, { status: "triggered", onchainBatchId: 10n });

  const verifier: SessionVerifier = {
    verify: async (token: string) => {
      if (token === "admin-token") {
        return { userId, email: "demo-agent@shambashield.test" };
      }
      if (token === "agent-token") {
        return { userId: agentId, email: "agent@shambashield.test" };
      }
      return null;
    },
  };
  const txServer: TxServer = {
    getAccount: async (accountId: string) => new Account(accountId, "42"),
    prepareTransaction: async (tx: Transaction) => tx,
  };
  const submitServer = {
    sendTransaction: async () => ({ status: "PENDING", hash: "d".repeat(64) }) as never,
    getTransaction: async () => ({ status: "SUCCESS", ledger: 102 }) as never,
  };
  const stellar: StellarConfig = {
    network: "testnet",
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: PASSPHRASE,
    coverPoolContractId: CONTRACT_ID,
    usdcSacAddress: null,
  };
  app = buildApp({
    logger: false,
    db,
    network: "testnet",
    stellar,
    chainServers: { txServer, submitServer },
    verifier,
    opsAdminEmails: ["demo-agent@shambashield.test"],
  });
  await app.ready();
}, 30_000);

afterAll(async () => {
  await app?.close();
  app = undefined;
  await testHandle?.close();
  testHandle = undefined;
  try {
    if (databaseCreated) {
      await adminHandle?.pool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
    }
  } finally {
    await adminHandle?.close();
    adminHandle = undefined;
  }
});

function requireApp(): FastifyInstance {
  if (app === undefined) {
    throw new Error("The integration test API app is not ready.");
  }
  return app;
}

describe("API challenge flow", () => {
  it("prepares and confirms a challenge inside the window", async () => {
    const server = requireApp();

    const prepare = await server.inject({
      method: "POST",
      url: `/api/batches/${openBatchId}/challenge/prepare`,
      headers: auth(),
      payload: { sourcePublicKey: WALLET, reasonHash: REASON_HASH },
    });
    expect(prepare.statusCode).toBe(200);
    const prepared = prepare.json() as { functionName: string; unsignedXdr: string };
    expect(prepared.functionName).toBe("challenge_observation");
    expect(prepared.unsignedXdr.length).toBeGreaterThan(100);

    const confirm = await server.inject({
      method: "POST",
      url: `/api/batches/${openBatchId}/challenge/confirm`,
      headers: auth(),
      payload: { signedXdr: signedXdr() },
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json()).toStrictEqual({
      batchId: openBatchId,
      txHash: "d".repeat(64),
      ledger: 102,
    });

    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const chainRows = await db
      .select({
        kind: chainTransactions.kind,
        idempotencyKey: chainTransactions.idempotencyKey,
        status: chainTransactions.status,
        txHash: chainTransactions.txHash,
      })
      .from(chainTransactions)
      .where(eq(chainTransactions.entityId, openBatchId));
    expect(chainRows).toStrictEqual([
      {
        kind: "challenge-observation",
        idempotencyKey: `challenge:${openBatchId}`,
        status: "confirmed",
        txHash: "d".repeat(64),
      },
    ]);

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, openBatchId));
    expect(audits.map((row) => row.action).sort()).toStrictEqual([
      "batch.challenge_prepare",
      "batch.challenge_submitted",
    ]);
  });

  it("rejects challenges without a proposal, past the window, or off chain", async () => {
    const server = requireApp();
    const payload = { sourcePublicKey: WALLET, reasonHash: REASON_HASH };

    const none = await server.inject({
      method: "POST",
      url: `/api/batches/${noProposalBatchId}/challenge/prepare`,
      headers: auth(),
      payload,
    });
    expect(none.statusCode).toBe(409);
    expect(none.json()).toMatchObject({ error: { code: "NO_PROPOSAL" } });

    const closed = await server.inject({
      method: "POST",
      url: `/api/batches/${closedBatchId}/challenge/prepare`,
      headers: auth(),
      payload,
    });
    expect(closed.statusCode).toBe(409);
    expect(closed.json()).toMatchObject({ error: { code: "CHALLENGE_WINDOW_CLOSED" } });

    const draft = await server.inject({
      method: "POST",
      url: `/api/batches/${draftBatchId}/challenge/prepare`,
      headers: auth(),
      payload,
    });
    expect(draft.statusCode).toBe(409);
    expect(draft.json()).toMatchObject({ error: { code: "BATCH_NOT_ON_CHAIN" } });

    const agent = await server.inject({
      method: "POST",
      url: `/api/batches/${openBatchId}/challenge/prepare`,
      headers: agentAuth(),
      payload,
    });
    expect(agent.statusCode).toBe(403);
  });
});

describe("API batch detail enrichment", () => {
  it("carries the proposal and resolution mirrors", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    await db.insert(batchResolutions).values({
      id: randomUUID(),
      batchId: closedBatchId,
      outcome: "triggered",
      method: "admin_fallback",
      evidenceHash: EVIDENCE_HASH,
      txHash: "e".repeat(64),
    });

    const open = await server.inject({
      method: "GET",
      url: `/api/batches/${openBatchId}`,
      headers: auth(),
    });
    expect(open.statusCode).toBe(200);
    const openBody = open.json() as {
      proposal: { status: string; challengeDeadline: string } | null;
      resolution: unknown;
    };
    expect(openBody.proposal).toMatchObject({ status: "proposed" });
    expect(typeof openBody.proposal?.challengeDeadline).toBe("string");
    expect(openBody.resolution).toBeNull();

    const closed = await server.inject({
      method: "GET",
      url: `/api/batches/${closedBatchId}`,
      headers: auth(),
    });
    expect(closed.statusCode).toBe(200);
    const closedBody = closed.json() as {
      resolution: { outcome: string; method: string } | null;
    };
    expect(closedBody.resolution).toMatchObject({
      outcome: "triggered",
      method: "admin_fallback",
    });
  });
});

describe("API resolve flow", () => {
  it("prepares and confirms an admin resolve", async () => {
    const server = requireApp();

    const prepare = await server.inject({
      method: "POST",
      url: `/api/batches/${closedBatchId}/resolve/prepare`,
      headers: auth(),
      payload: { sourcePublicKey: WALLET, triggered: true, evidenceHash: EVIDENCE_HASH },
    });
    expect(prepare.statusCode).toBe(200);
    const prepared = prepare.json() as { functionName: string; unsignedXdr: string };
    expect(prepared.functionName).toBe("resolve_batch");

    const confirm = await server.inject({
      method: "POST",
      url: `/api/batches/${closedBatchId}/resolve/confirm`,
      headers: auth(),
      payload: { signedXdr: signedXdr() },
    });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json()).toStrictEqual({
      batchId: closedBatchId,
      txHash: "d".repeat(64),
      ledger: 102,
    });

    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const chainRows = await db
      .select({
        kind: chainTransactions.kind,
        idempotencyKey: chainTransactions.idempotencyKey,
        status: chainTransactions.status,
        txHash: chainTransactions.txHash,
      })
      .from(chainTransactions)
      .where(eq(chainTransactions.entityId, closedBatchId));
    expect(chainRows).toStrictEqual([
      {
        kind: "resolve-batch",
        idempotencyKey: `resolve:${closedBatchId}`,
        status: "confirmed",
        txHash: "d".repeat(64),
      },
    ]);
  });

  it("gates resolve on ops access and rejects resolved batches", async () => {
    const server = requireApp();
    const payload = {
      sourcePublicKey: WALLET,
      triggered: false,
      evidenceHash: EVIDENCE_HASH,
    };

    const agent = await server.inject({
      method: "POST",
      url: `/api/batches/${closedBatchId}/resolve/prepare`,
      headers: agentAuth(),
      payload,
    });
    expect(agent.statusCode).toBe(403);

    const resolved = await server.inject({
      method: "POST",
      url: `/api/batches/${triggeredBatchId}/resolve/prepare`,
      headers: auth(),
      payload,
    });
    expect(resolved.statusCode).toBe(409);
    expect(resolved.json()).toMatchObject({ error: { code: "BATCH_ALREADY_RESOLVED" } });
  });
});
