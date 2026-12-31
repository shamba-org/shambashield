/**
 * E2E: triggered batch to settled mobile-money cash-outs.
 * Keeper-signed claims for every enrollee, claim confirmations
 * from chain events, anchor cash-out plus settlement poll, and a
 * reconcile that matches chain paid against the database. Local
 * stack only: Postgres plus stubbed RPC servers. Fake PII only.
 */
import { createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Address, Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { buildClaimTx } from "@shambashield/stellar";
import { cashoutRequests, claims, coverBatches, enrollments } from "@shambashield/db";
import { gridRefFor, orgRefFor } from "@shambashield/shared";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleReconcileStore } from "../../apps/worker/src/chain/reconcile-store.ts";
import { runCashoutPoll } from "../../apps/worker/src/jobs/cashout-poll.ts";
import { runCashoutSubmit } from "../../apps/worker/src/jobs/cashout-submit.ts";
import { runClaimKeeper } from "../../apps/worker/src/jobs/claim-keeper.ts";
import { runFinalizeReady } from "../../apps/worker/src/jobs/finalize-ready.ts";
import { runOraclePropose } from "../../apps/worker/src/jobs/oracle-propose.ts";
import { runReconcile } from "../../apps/worker/src/jobs/reconcile.ts";
import { runWeatherEvaluate } from "../../apps/worker/src/jobs/weather-evaluate.ts";
import type { AnchorAdapter } from "../../apps/worker/src/payouts/anchor-adapter.ts";
import { drizzleCashoutStore } from "../../apps/worker/src/payouts/cashout-store.ts";
import { drizzleClaimKeeperStore } from "../../apps/worker/src/payouts/store.ts";
import {
  createChirpsProvider,
  CHIRPS_DATASET_VERSION,
} from "../../apps/worker/src/weather/chirps.ts";
import {
  createNasaPowerProvider,
  NASA_POWER_DATASET_VERSION,
} from "../../apps/worker/src/weather/nasa-power.ts";
import {
  drizzleProposalStore,
  drizzleWeatherStore,
} from "../../apps/worker/src/weather/store.ts";
import {
  buildE2eApp,
  createE2eDatabase,
  e2eMapValue,
  e2ePoolClient,
  e2eSignedXdr,
  e2eStellarConfig,
  e2eSubmitServer,
  e2eSyncEvents,
  e2eTopic,
  e2eTxServer,
  type E2eApp,
  type E2eDatabase,
} from "./harness.ts";

const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const GRID_CELL = "chirps-0.05:1830:4344";
const PAYOUT_STROOPS = 100_000_000n;
const ONCHAIN_BATCH_ID = 7n;
const EVALUATE_NOW = new Date("2027-06-02T00:00:00Z");
const PROPOSE_NOW = new Date("2027-06-02T01:00:00Z");
const DEADLINE_SECS = Math.floor(PROPOSE_NOW.getTime() / 1000) + 172_800;
const FINALIZE_NOW = new Date((DEADLINE_SECS + 3_600) * 1000);

let setup: E2eDatabase;
let api: E2eApp;
let sessionToken = "";
let batchId = "";
let snapshotDir = "";
let dataHash = "";
const claimIds: string[] = [];

/** In-memory stand-in for the pilot anchor partner. */
function fakeAnchor(): AnchorAdapter & { calls: number } {
  const ledger = new Map<string, "pending" | "paid">();
  return {
    provider: "e2e-anchor",
    calls: 0,
    async createCashout(input) {
      this.calls += 1;
      const externalId = `anchor-${input.claimId.slice(0, 8)}`;
      ledger.set(externalId, "pending");
      return { externalId, status: "pending" };
    },
    async getCashoutStatus(externalId: string) {
      this.calls += 1;
      ledger.set(externalId, "paid");
      return { externalId, status: "paid" };
    },
    verifyWebhook() {
      return true;
    },
  };
}

beforeAll(async () => {
  setup = await createE2eDatabase("payout");
  api = await buildE2eApp(setup.db, setup);
  snapshotDir = await mkdtemp(join(tmpdir(), "shamba-e2e-payout-"));
}, 30_000);

afterAll(async () => {
  await api.app.close();
  await setup.close();
});

function sessionAuth(): { authorization: string } {
  return { authorization: `Bearer ${sessionToken}` };
}

async function writeSnapshot(source: string, datasetVersion: string): Promise<void> {
  const folder = join(snapshotDir, source, GRID_CELL);
  await mkdir(folder, { recursive: true });
  const daily: Array<{ date: string; mm: string }> = [];
  const cursor = new Date("2027-03-01T00:00:00Z");
  const end = new Date("2027-05-31T00:00:00Z");
  while (cursor <= end) {
    daily.push({ date: cursor.toISOString().slice(0, 10), mm: "0.5" });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  await writeFile(
    join(folder, "2027-03-01_2027-05-31.json"),
    JSON.stringify({
      format: "shambashield-weather-snapshot/1",
      source,
      datasetVersion,
      gridCellId: GRID_CELL,
      startDate: "2027-03-01",
      endDate: "2027-05-31",
      timezone: "Africa/Nairobi",
      daily,
    }),
  );
}

function localSigners(): {
  endpoints: Array<{ url: string; signer: string }>;
  localKeys: Map<string, string>;
} {
  const endpoints: Array<{ url: string; signer: string }> = [];
  const localKeys = new Map<string, string>();
  for (let index = 0; index < 3; index += 1) {
    const seedHex = Buffer.from(Keypair.random().rawSecretKey()).toString("hex");
    const privateKey = createPrivateKey({
      key: Buffer.concat([
        Buffer.from("302e020100300506032b657004220420", "hex"),
        Buffer.from(seedHex, "hex"),
      ]),
      format: "der",
      type: "pkcs8",
    });
    const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" });
    const signer = Buffer.from(spki.subarray(-32)).toString("hex");
    endpoints.push({ url: `local:oracle-${index}`, signer });
    localKeys.set(signer, seedHex);
  }
  return { endpoints, localKeys };
}

function scvStatus(name: string): xdr.ScVal {
  return xdr.ScVal.scvVec([nativeToScVal(name, { type: "symbol" })]);
}

describe("payout flow", () => {
  it("reaches a triggered batch through the live flow", async () => {
    const invite = await api.app.inject({
      method: "POST",
      url: "/api/ops/invites",
      headers: api.opsAuth,
      payload: { email: "demo-agent@shambashield.test" },
    });
    expect(invite.statusCode).toBe(201);
    const login = await api.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        email: "demo-agent@shambashield.test",
        code: (invite.json() as { code: string }).code,
      },
    });
    sessionToken = (login.json() as { token: string }).token;

    const csv = readFileSync(join(FIXTURES_DIR, "farmers.csv"), "utf8");
    const imported = await api.app.inject({
      method: "POST",
      url: "/api/farmers/import",
      headers: sessionAuth(),
      payload: { orgId: setup.orgId, csv },
    });
    expect(imported.statusCode).toBe(201);

    const created = await api.app.inject({
      method: "POST",
      url: "/api/batches",
      headers: sessionAuth(),
      payload: {
        orgId: setup.orgId,
        seasonName: "E2E Payout Rains",
        gridCellId: GRID_CELL,
        timezone: "Africa/Nairobi",
        seasonStart: "2027-03-01T00:00:00Z",
        seasonEnd: "2027-05-31T20:00:00Z",
        evaluationAt: "2027-06-15T23:59:59Z",
        thresholdMmX100: 8000,
        payoutAmountStroops: PAYOUT_STROOPS.toString(),
        premiumStroops: "0",
      },
    });
    expect(created.statusCode).toBe(201);
    const draft = created.json() as {
      batch: {
        id: string;
        merkleRoot: string;
        totalLiabilityStroops: string;
        evaluationAt: string;
        thresholdMmX100: number;
      };
    };
    batchId = draft.batch.id;

    const orgs = await api.app.inject({
      method: "GET",
      url: `/api/orgs/${setup.orgId}`,
      headers: sessionAuth(),
    });
    const settlement = (orgs.json() as { organization: { settlementAddress: string } })
      .organization.settlementAddress;
    const prepare = await api.app.inject({
      method: "POST",
      url: `/api/batches/${batchId}/prepare`,
      headers: sessionAuth(),
      payload: { sourcePublicKey: settlement },
    });
    expect(prepare.statusCode).toBe(200);
    const confirm = await api.app.inject({
      method: "POST",
      url: `/api/batches/${batchId}/confirm`,
      headers: sessionAuth(),
      payload: { signedXdr: e2eSignedXdr() },
    });
    expect(confirm.statusCode).toBe(200);

    const [orgRef, gridRef] = await Promise.all([
      orgRefFor(setup.orgId),
      gridRefFor(GRID_CELL),
    ]);
    const linked = await e2eSyncEvents(setup.db, [
      {
        ledger: 100,
        topic: e2eTopic("batch_created"),
        value: e2eMapValue({
          batch_id: nativeToScVal(ONCHAIN_BATCH_ID, { type: "u64" }),
          org_ref: nativeToScVal(Buffer.from(orgRef, "hex"), { type: "bytes" }),
          grid_ref: nativeToScVal(Buffer.from(gridRef, "hex"), { type: "bytes" }),
          liability: nativeToScVal(BigInt(draft.batch.totalLiabilityStroops), {
            type: "i128",
          }),
          merkle_root: nativeToScVal(Buffer.from(draft.batch.merkleRoot, "hex"), {
            type: "bytes",
          }),
          evaluation_ts: nativeToScVal(
            BigInt(Math.floor(new Date(draft.batch.evaluationAt).getTime() / 1000)),
            { type: "u64" },
          ),
          threshold_mm_x100: nativeToScVal(draft.batch.thresholdMmX100, { type: "u32" }),
        }),
        txHash: "a".repeat(64),
      },
    ]);
    expect(linked).toStrictEqual({ handled: 1, skipped: 0 });

    await writeSnapshot("chirps", CHIRPS_DATASET_VERSION);
    await writeSnapshot("nasa-power", NASA_POWER_DATASET_VERSION);
    await setup.db
      .update(coverBatches)
      .set({
        seasonStartTs: new Date("2027-03-01T00:00:00Z"),
        seasonEndTs: new Date("2027-05-31T20:00:00Z"),
        evaluationTs: new Date("2027-06-01T06:00:00Z"),
      })
      .where(eq(coverBatches.id, batchId));
    const evaluated = await runWeatherEvaluate(batchId, {
      store: drizzleWeatherStore(setup.db),
      primary: createChirpsProvider(snapshotDir),
      check: createNasaPowerProvider(snapshotDir),
      now: () => EVALUATE_NOW,
    });
    expect(evaluated.primaryTriggered).toBe(true);

    const { endpoints, localKeys } = localSigners();
    const oracleKeeper = Keypair.random();
    const proposed = await runOraclePropose(batchId, {
      store: drizzleProposalStore(setup.db),
      poolClient: { getBatch: async () => ({ status: "Active" }) } as never,
      txServer: e2eTxServer(),
      submitServer: e2eSubmitServer("f").server,
      stellarConfig: e2eStellarConfig(),
      network: "testnet",
      keeperAddress: oracleKeeper.publicKey(),
      keeperKeypair: oracleKeeper,
      signerEndpoints: endpoints,
      localKeys,
      now: () => PROPOSE_NOW,
    });
    expect(proposed.proposed).toBe(true);
    dataHash = (await drizzleProposalStore(setup.db).loadProposal(batchId))?.dataHash ?? "";
    expect(dataHash).toMatch(/^[0-9a-f]{64}$/);

    const challenged = await e2eSyncEvents(
      setup.db,
      [
        {
          ledger: 110,
          topic: e2eTopic("observation_proposed"),
          value: e2eMapValue({
            batch_id: nativeToScVal(ONCHAIN_BATCH_ID, { type: "u64" }),
            rainfall_mm_x100: nativeToScVal(4600, { type: "u32" }),
            data_hash: nativeToScVal(Buffer.from(dataHash, "hex"), { type: "bytes" }),
            challenge_deadline: nativeToScVal(BigInt(DEADLINE_SECS), { type: "u64" }),
          }),
          txHash: "b".repeat(64),
        },
      ],
      101,
    );
    expect(challenged).toStrictEqual({ handled: 1, skipped: 0 });

    const finalized = await runFinalizeReady(batchId, {
      store: drizzleProposalStore(setup.db),
      poolClient: {
        getBatch: async () =>
          ({ status: "Proposed", challengeDeadline: BigInt(DEADLINE_SECS) }) as never,
      },
      txServer: e2eTxServer(),
      submitServer: e2eSubmitServer("c").server,
      stellarConfig: e2eStellarConfig(),
      keeperAddress: oracleKeeper.publicKey(),
      keeperKeypair: oracleKeeper,
      now: () => FINALIZE_NOW,
    });
    expect(finalized.finalized).toBe(true);

    const triggered = await e2eSyncEvents(
      setup.db,
      [
        {
          ledger: 120,
          topic: e2eTopic("batch_finalized"),
          value: e2eMapValue({
            batch_id: nativeToScVal(ONCHAIN_BATCH_ID, { type: "u64" }),
            status: scvStatus("Triggered"),
          }),
          txHash: "d".repeat(64),
        },
      ],
      111,
    );
    expect(triggered).toStrictEqual({ handled: 1, skipped: 0 });
  });

  it("sweeps every claimant with keeper-signed claims", async () => {
    const keeper = Keypair.random();
    const submitter = e2eSubmitServer("e");
    const result = await runClaimKeeper({
      store: drizzleClaimKeeperStore(setup.db),
      client: {
        getBatch: async () => ({ status: "Triggered" }),
        isClaimed: async () => false,
      } as never,
      config: e2eStellarConfig(),
      keeper,
      submitServer: submitter.server,
      batchId,
      buildTx: (input, config) => buildClaimTx(input, config, e2eTxServer()),
    });
    expect(result).toStrictEqual({
      action: "swept",
      processed: 5,
      submitted: 5,
      healed: 0,
      failed: 0,
    });
    expect(submitter.hashes).toHaveLength(5);
  });

  it("confirms each claim from chain events", async () => {
    const rows = await setup.db
      .select({
        wallet: enrollments.payoutAddress,
        leafHash: enrollments.leafHash,
      })
      .from(enrollments)
      .where(eq(enrollments.batchId, batchId))
      .orderBy(asc(enrollments.leafIndex));
    expect(rows).toHaveLength(5);

    const synced = await e2eSyncEvents(
      setup.db,
      rows.map((row, index) => ({
        ledger: 130 + index,
        topic: e2eTopic("claim_paid"),
        value: e2eMapValue({
          batch_id: nativeToScVal(ONCHAIN_BATCH_ID, { type: "u64" }),
          wallet: Address.fromString(row.wallet).toScVal(),
          amount: nativeToScVal(PAYOUT_STROOPS, { type: "i128" }),
          leaf_hash: nativeToScVal(Buffer.from(row.leafHash, "hex"), { type: "bytes" }),
        }),
        txHash: `${(index + 1).toString(16)}`.padStart(64, "9"),
      })),
      121,
    );
    expect(synced).toStrictEqual({ handled: 5, skipped: 0 });

    const payouts = await api.app.inject({
      method: "GET",
      url: `/api/batches/${batchId}/payouts`,
      headers: sessionAuth(),
    });
    expect(payouts.statusCode).toBe(200);
    const body = payouts.json() as {
      payouts: Array<{ payoutStatus: string; proofValid: boolean }>;
    };
    expect(body.payouts).toHaveLength(5);
    expect(body.payouts.every((row) => row.payoutStatus === "confirmed")).toBe(true);
    expect(body.payouts.every((row) => row.proofValid)).toBe(true);
  });

  it("cashes every claim out through the anchor", async () => {
    const rows = await setup.db
      .select({ id: claims.id, status: claims.status })
      .from(claims)
      .where(eq(claims.batchId, batchId));
    expect(rows).toHaveLength(5);
    expect(rows.every((row) => row.status === "confirmed")).toBe(true);

    const anchor = fakeAnchor();
    const store = drizzleCashoutStore(setup.db);
    for (const row of rows) {
      const submitted = await runCashoutSubmit({ store, adapter: anchor, claimId: row.id });
      expect(submitted.action).toBe("created");
      claimIds.push(row.id);
    }
    const polled = await runCashoutPoll({ store, adapter: anchor, batchId });
    expect(polled).toStrictEqual({
      action: "polled",
      checked: 5,
      updated: 5,
      skipped: 0,
      errors: 0,
    });

    const settled = await setup.db
      .select({ status: cashoutRequests.status })
      .from(cashoutRequests);
    expect(settled).toHaveLength(5);
    expect(settled.every((row) => row.status === "paid")).toBe(true);

    const detail = await api.app.inject({
      method: "GET",
      url: `/api/claims/${claimIds[0]}`,
      headers: sessionAuth(),
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json() as { cashout: { status: string } | null };
    expect(body.cashout?.status).toBe("paid");
  });

  it("reconciles chain paid against the database", async () => {
    const expected = PAYOUT_STROOPS * 5n;
    const result = await runReconcile({
      store: drizzleReconcileStore(setup.db),
      client: {
        ...e2ePoolClient({ nextBatchId: 8n }),
        getBatch: (async (id: bigint) =>
          id === ONCHAIN_BATCH_ID ? { paidAmount: expected } : null) as never,
      },
      now: () => new Date("2027-06-05T00:00:00Z"),
    });
    expect(result.action).toBe("reconciled");
    expect(result.chainPaid).toBe(expected);
    expect(result.dbPaid).toBe(expected);
    expect(result.difference).toBe(0n);
    expect(result.status).toBe("matched");

    const reconciliation = await api.app.inject({
      method: "GET",
      url: "/api/ops/reconciliation?limit=5",
      headers: api.opsAuth,
    });
    expect(reconciliation.statusCode).toBe(200);
    const body = reconciliation.json() as {
      snapshots: Array<{ status: string; difference: string }>;
    };
    expect(body.snapshots[0]?.status).toBe("matched");
    expect(body.snapshots[0]?.difference).toBe("0");
  });
});
