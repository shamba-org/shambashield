import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDb, seedFakeData, type DbHandle } from "@shambashield/db";
import { verifyMerkleProof } from "@shambashield/shared";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.ts";
import type { SessionVerifier } from "../src/plugins/auth.ts";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);
const FIXTURE_CSV = readFileSync(
  new URL("../../../tests/fixtures/farmers.csv", import.meta.url),
  "utf8",
);
const HEX32 = /^[0-9a-f]{64}$/;
const FARMER_REFS = ["FARM-001", "FARM-002", "FARM-003", "FARM-004", "FARM-005"];
const FARMER_WALLETS = [
  "GCFIRY65OQE7DFP5KLNS2PF2LVZMUZYJX4OZIEQ36N2IQANUB5XVYOJR",
  "GCATS5YOVB6ROX2WUNKGNQ2MP3GMXDMKSG2O4N5CLX3A6W4PZGZZI55U",
  "GDWUSKGGFDI4FRXK5EBTRECZSVQSSWJHHJOGH6JWG3AUMFFMQ435DIAG",
  "GDFJHLAXAUMHA4OWPOB4P7YO72AQR2HMIUYFOXLXE2DZGM633K7HZDQP",
  "GBXHUHG5FGYLPD6RHL2MKWMP572O6KUXCZXDZJXS4T57ZTMAKBN7DWXN",
];

interface FarmerView {
  id: string;
  externalRef: string;
  displayName: string;
  maskedPhone: string;
  gridCellId: string;
  payoutAddress: string;
  status: string;
}

interface BatchView {
  id: string;
  status: string;
  onchainBatchId: string | null;
  merkleRoot: string | null;
  enrollmentCount: number;
  payoutAmountStroops: string;
  premiumStroops: string;
  totalLiabilityStroops: string;
  txHash: string | null;
}

interface PayoutView {
  externalRef: string;
  displayName: string;
  wallet: string;
  amountStroops: string;
  leafIndex: number;
  leafHash: string;
  proof: string[];
  proofValid: boolean;
  payoutStatus: string;
}

function parseLocalBaseUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("TEST_DATABASE_URL must use the postgres or postgresql protocol.");
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error("Refusing to run the API integration test on a non-local Postgres host.");
  }
  return url;
}

function dateAfter(days: number, time: string): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.toISOString().slice(0, 10)}T${time}Z`;
}

let adminHandle: DbHandle | undefined;
let testHandle: DbHandle | undefined;
let app: FastifyInstance | undefined;
let databaseName = "";
let databaseCreated = false;

beforeAll(async () => {
  const baseUrl = parseLocalBaseUrl(
    process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  databaseName = `shambashield_api_test_${process.pid}_${randomBytes(4).toString("hex")}`;

  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${databaseName}`;

  adminHandle = createDb(adminUrl.toString());
  try {
    await adminHandle.pool.query(`CREATE DATABASE "${databaseName}"`);
    databaseCreated = true;
  } catch (error) {
    await adminHandle.close();
    adminHandle = undefined;
    throw new Error(
      `Could not create the temporary Postgres database. Start local Postgres first or set TEST_DATABASE_URL. ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  testHandle = createDb(testUrl.toString());
  await migrate(testHandle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  const seed = await seedFakeData(testUrl.toString());
  const verifier: SessionVerifier = {
    verify: async (token: string) =>
      token === "demo-token"
        ? { userId: seed.userId, email: "demo-agent@shambashield.test" }
        : null,
  };
  app = buildApp({ logger: false, db: testHandle.db, network: "testnet", verifier });
  await app.ready();
}, 30_000);

afterAll(async () => {
  if (app !== undefined) {
    await app.close();
    app = undefined;
  }
  if (testHandle !== undefined) {
    await testHandle.close();
    testHandle = undefined;
  }
  if (adminHandle !== undefined) {
    try {
      if (databaseCreated) {
        await adminHandle.pool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      }
    } finally {
      await adminHandle.close();
      adminHandle = undefined;
    }
  }
});

function requireApp(): FastifyInstance {
  if (app === undefined) {
    throw new Error("The integration test API app is not ready.");
  }
  return app;
}

function requireTestHandle(): DbHandle {
  if (testHandle === undefined) {
    throw new Error("The integration test database handle is not ready.");
  }
  return testHandle;
}

describe("API local cooperative flow on temporary Postgres", () => {
  it("imports farmers, creates a draft batch, and returns valid unconfirmed proofs", async () => {
    const server = requireApp();
    const dbHandle = requireTestHandle();

    const orgsResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" }, method: "GET", url: "/api/orgs" });
    expect(orgsResponse.statusCode).toBe(200);
    const orgsBody = orgsResponse.json() as {
      organizations: Array<{ id: string; name: string; status: string }>;
    };
    const org = orgsBody.organizations.find(
      (item) => item.name === "Mtwapa Demo Cooperative",
    );
    if (org === undefined) {
      throw new Error("The seeded demo cooperative was not returned.");
    }
    expect(org.status).toBe("active");

    const importResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" },
      method: "POST",
      url: "/api/farmers/import",
      payload: { orgId: org.id, csv: FIXTURE_CSV },
    });
    expect(importResponse.statusCode).toBe(201);
    const imported = importResponse.json() as {
      importedCount: number;
      warnings: string[];
      farmers: FarmerView[];
    };
    expect(imported.importedCount).toBe(5);
    expect(imported.warnings).toEqual([]);
    expect(imported.farmers.map((farmer) => farmer.externalRef)).toEqual(FARMER_REFS);
    expect(imported.farmers.every((farmer) => farmer.gridCellId === "chirps-0.05:1830:4344")).toBe(
      true,
    );
    expect(imported.farmers.map((farmer) => farmer.payoutAddress)).toEqual(FARMER_WALLETS);
    expect(imported.farmers[0]?.maskedPhone).toBe("+25****01");
    expect(importResponse.body).not.toContain("+254700000101");

    const duplicateResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" },
      method: "POST",
      url: "/api/farmers/import",
      payload: { orgId: org.id, csv: FIXTURE_CSV },
    });
    expect(duplicateResponse.statusCode).toBe(409);
    expect(duplicateResponse.json()).toMatchObject({
      error: { code: "DUPLICATE_FARMER" },
    });

    const farmerListResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" },
      method: "GET",
      url: `/api/farmers?orgId=${org.id}`,
    });
    expect(farmerListResponse.statusCode).toBe(200);
    const farmerList = farmerListResponse.json() as { farmers: FarmerView[] };
    expect(farmerList.farmers).toHaveLength(5);
    expect(farmerList.farmers.map((farmer) => farmer.externalRef)).toEqual(FARMER_REFS);
    expect(farmerList.farmers.every((farmer) => farmer.maskedPhone.includes("****"))).toBe(true);
    expect(farmerListResponse.body).not.toContain("+254700000101");

    const batchResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" },
      method: "POST",
      url: "/api/batches",
      payload: {
        orgId: org.id,
        seasonName: "Integration Test Batch",
        gridCellId: "chirps-0.05:1830:4344",
        timezone: "Africa/Nairobi",
        seasonStart: dateAfter(30, "00:00:00"),
        seasonEnd: dateAfter(150, "23:59:59"),
        evaluationAt: dateAfter(165, "23:59:59"),
        thresholdMmX100: 8000,
        payoutAmountStroops: "100000000",
        premiumStroops: "0",
      },
    });
    expect(batchResponse.statusCode).toBe(201);
    const created = batchResponse.json() as {
      batch: BatchView;
      previewLeafBatchId: string;
      network: string;
    };
    expect(created.network).toBe("testnet");
    expect(created.previewLeafBatchId).toMatch(/^[1-9]\d*$/);
    expect(created.batch).toMatchObject({
      status: "draft",
      onchainBatchId: null,
      enrollmentCount: 5,
      payoutAmountStroops: "100000000",
      premiumStroops: "0",
      totalLiabilityStroops: "500000000",
      txHash: null,
    });
    const merkleRoot = created.batch.merkleRoot;
    if (merkleRoot === null) {
      throw new Error("The local draft batch has no Merkle root.");
    }
    expect(merkleRoot).toMatch(HEX32);

    const batchDetailResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" },
      method: "GET",
      url: `/api/batches/${created.batch.id}`,
    });
    expect(batchDetailResponse.statusCode).toBe(200);
    const batchDetail = batchDetailResponse.json() as {
      batch: BatchView;
      previewLeafBatchId: string;
      network: string;
    };
    expect(batchDetail.batch.id).toBe(created.batch.id);
    expect(batchDetail.batch.enrollmentCount).toBe(5);
    expect(batchDetail.batch.merkleRoot).toBe(merkleRoot);
    expect(batchDetail.previewLeafBatchId).toBe(created.previewLeafBatchId);
    expect(batchDetail.network).toBe("testnet");

    const payoutsResponse = await server.inject({
      headers: { authorization: "Bearer demo-token" },
      method: "GET",
      url: `/api/batches/${created.batch.id}/payouts`,
    });
    expect(payoutsResponse.statusCode).toBe(200);
    const payoutsBody = payoutsResponse.json() as {
      batchId: string;
      batchStatus: string;
      onchainBatchId: string | null;
      merkleRoot: string;
      previewLeafBatchId: string;
      payoutStatus: string;
      network: string;
      payouts: PayoutView[];
    };
    expect(payoutsBody).toMatchObject({
      batchId: created.batch.id,
      batchStatus: "draft",
      onchainBatchId: null,
      merkleRoot,
      previewLeafBatchId: created.previewLeafBatchId,
      payoutStatus: "unconfirmed",
      network: "testnet",
    });
    expect(payoutsBody.payouts).toHaveLength(5);
    expect(payoutsBody.payouts.map((payout) => payout.externalRef)).toEqual(FARMER_REFS);
    expect(payoutsBody.payouts.map((payout) => payout.leafIndex)).toEqual([0, 1, 2, 3, 4]);

    const leafHashes = new Set<string>();
    for (const payout of payoutsBody.payouts) {
      expect(payout.proofValid).toBe(true);
      expect(payout.payoutStatus).toBe("unconfirmed");
      expect(payout.amountStroops).toBe("100000000");
      expect(payout.leafHash).toMatch(HEX32);
      expect(payout.proof.length).toBeGreaterThan(0);
      expect(payout.proof.every((hash) => HEX32.test(hash))).toBe(true);
      expect(leafHashes.has(payout.leafHash)).toBe(false);
      leafHashes.add(payout.leafHash);
      expect(
        await verifyMerkleProof({
          leaf: payout.leafHash,
          proof: payout.proof,
          root: merkleRoot,
        }),
      ).toBe(true);
    }

    const claimsResult = await dbHandle.pool.query(
      "SELECT count(*)::int AS count FROM claims",
    );
    expect(claimsResult.rows[0]?.count).toBe(0);
    const batchRowResult = await dbHandle.pool.query(
      "SELECT status, onchain_batch_id FROM cover_batches WHERE id = $1",
      [created.batch.id],
    );
    expect(batchRowResult.rows[0]).toEqual({
      status: "draft",
      onchain_batch_id: null,
    });
  });
});
