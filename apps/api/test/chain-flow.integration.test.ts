import { randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  auditLog,
  chainTransactions,
  coverBatches,
  createDb,
  enrollments,
  farmers,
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

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;
let orgId = "";
let userId = "";
let agentId = "";
let batchId = "";

function auth(): { authorization: string } {
  return { authorization: "Bearer admin-token" };
}

function agentAuth(): { authorization: string } {
  return { authorization: "Bearer agent-token" };
}

function stellarConfig(): StellarConfig {
  return {
    network: "testnet",
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: PASSPHRASE,
    coverPoolContractId: CONTRACT_ID,
    usdcSacAddress: null,
  };
}

function fakeTxServer(): TxServer {
  return {
    getAccount: async (accountId: string) => new Account(accountId, "42"),
    prepareTransaction: async (tx: Transaction) => tx,
  };
}

function fakeSubmitServer() {
  return {
    sendTransaction: async () => ({ status: "PENDING", hash: "f".repeat(64) }) as never,
    getTransaction: async () => ({ status: "SUCCESS", ledger: 101 }) as never,
  };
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

beforeAll(async () => {
  const baseUrl = new URL(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  if (!LOCAL_HOSTS.has(baseUrl.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  databaseName = `shambashield_chain_test_${process.pid}_${randomBytes(4).toString("hex")}`;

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

  const farmerId = randomUUID();
  await db.insert(farmers).values({
    id: farmerId,
    orgId,
    externalRef: "FARM-CHAIN-1",
    fullNameEnc: "enc",
    phoneEnc: "enc",
    phoneHash: `ph-${randomUUID()}`,
    lat: "-0.123456",
    lon: "36.123456",
    gridCellId: "cell-001",
    status: "active",
  });
  batchId = randomUUID();
  await db.insert(coverBatches).values({
    id: batchId,
    orgId,
    seasonName: "chain-test",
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
    status: "draft",
  });
  await db.insert(enrollments).values({
    id: randomUUID(),
    batchId,
    farmerId,
    payoutAddress: WALLET,
    leafHash: "77".repeat(32),
    leafIndex: 0,
    merkleProof: [],
    status: "enrolled",
  });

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
  app = buildApp({
    logger: false,
    db,
    network: "testnet",
    stellar: stellarConfig(),
    chainServers: { txServer: fakeTxServer(), submitServer: fakeSubmitServer() },
    verifier,
    opsAdminEmails: [],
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

describe("API batch prepare and confirm", () => {
  it("prepares unsigned XDR without changing the batch", async () => {
    const server = requireApp();

    const response = await server.inject({
      method: "POST",
      url: `/api/batches/${batchId}/prepare`,
      headers: auth(),
      payload: { sourcePublicKey: WALLET },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as {
      batchId: string;
      functionName: string;
      unsignedXdr: string;
      network: string;
    };
    expect(body).toMatchObject({
      batchId,
      functionName: "create_batch",
      network: "testnet",
    });
    expect(body.unsignedXdr.length).toBeGreaterThan(100);

    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }
    const rows = await db
      .select({ status: coverBatches.status })
      .from(coverBatches)
      .where(eq(coverBatches.id, batchId));
    expect(rows[0]?.status).toBe("draft");
  });

  it("rejects prepare for agents and invalid wallets", async () => {
    const server = requireApp();

    const agent = await server.inject({
      method: "POST",
      url: `/api/batches/${batchId}/prepare`,
      headers: agentAuth(),
      payload: { sourcePublicKey: WALLET },
    });
    expect(agent.statusCode).toBe(403);

    const invalid = await server.inject({
      method: "POST",
      url: `/api/batches/${batchId}/prepare`,
      headers: auth(),
      payload: { sourcePublicKey: "not-a-wallet" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
  });

  it("confirms once, then reports already submitted", async () => {
    const server = requireApp();
    const db = testHandle?.db;
    if (!db) {
      throw new Error("The integration test database handle is not ready.");
    }

    const first = await server.inject({
      method: "POST",
      url: `/api/batches/${batchId}/confirm`,
      headers: auth(),
      payload: { signedXdr: signedXdr() },
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toStrictEqual({
      batchId,
      txHash: "f".repeat(64),
      ledger: 101,
      status: "pending_chain",
    });

    const rows = await db
      .select({ status: coverBatches.status, txHash: coverBatches.txHash })
      .from(coverBatches)
      .where(eq(coverBatches.id, batchId));
    expect(rows[0]).toStrictEqual({ status: "pending_chain", txHash: "f".repeat(64) });

    const chainRows = await db
      .select({
        kind: chainTransactions.kind,
        entityId: chainTransactions.entityId,
        idempotencyKey: chainTransactions.idempotencyKey,
        status: chainTransactions.status,
        txHash: chainTransactions.txHash,
      })
      .from(chainTransactions)
      .where(eq(chainTransactions.entityId, batchId));
    expect(chainRows).toStrictEqual([
      {
        kind: "batch-register",
        entityId: batchId,
        idempotencyKey: `batch-register:${batchId}`,
        status: "confirmed",
        txHash: "f".repeat(64),
      },
    ]);

    const second = await server.inject({
      method: "POST",
      url: `/api/batches/${batchId}/confirm`,
      headers: auth(),
      payload: { signedXdr: signedXdr() },
    });
    expect(second.statusCode).toBe(409);
    expect(second.json()).toMatchObject({ error: { code: "BATCH_ALREADY_SUBMITTED" } });

    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, batchId));
    const actions = audits.map((row) => row.action).sort();
    expect(actions).toStrictEqual(["batch.prepare", "batch.submitted"]);
    expect(audits[0]).toMatchObject({ actorType: "user", actorId: userId, orgId });
  });
});
