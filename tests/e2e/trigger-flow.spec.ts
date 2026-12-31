/**
 * E2E: drought season to a triggered batch.
 * Active on-chain batch, real weather snapshot files, weather
 * evaluation, oracle signatures plus on-chain proposal, challenge
 * window from the chain event, finalize after the window, and the
 * finalized sync that records the resolution. Local stack only:
 * Postgres plus stubbed RPC servers. Fake PII only.
 */
import { createPrivateKey, createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { coverBatches } from "@shambashield/db";
import { gridRefFor, orgRefFor } from "@shambashield/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runFinalizeReady } from "../../apps/worker/src/jobs/finalize-ready.ts";
import { runOraclePropose } from "../../apps/worker/src/jobs/oracle-propose.ts";
import { runWeatherEvaluate } from "../../apps/worker/src/jobs/weather-evaluate.ts";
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
const SEASON_START = "2027-03-01T00:00:00Z";
const SEASON_END = "2027-05-31T20:00:00Z";
const EVALUATION_TS = "2027-06-01T06:00:00Z";
const EVALUATE_NOW = new Date("2027-06-02T00:00:00Z");
const PROPOSE_NOW = new Date("2027-06-02T01:00:00Z");
const CHALLENGE_WINDOW_SECS = 172_800;
const DEADLINE_SECS = Math.floor(PROPOSE_NOW.getTime() / 1000) + CHALLENGE_WINDOW_SECS;
const FINALIZE_NOW = new Date((DEADLINE_SECS + 3_600) * 1000);
const DAILY_MM = "0.5";
const ONCHAIN_BATCH_ID = 7n;

let setup: E2eDatabase;
let api: E2eApp;
let sessionToken = "";
let batchId = "";
let snapshotDir = "";
let dataHash = "";

beforeAll(async () => {
  setup = await createE2eDatabase("trigger");
  api = await buildE2eApp(setup.db, setup);
  snapshotDir = await mkdtemp(join(tmpdir(), "shamba-e2e-weather-"));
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
    daily.push({ date: cursor.toISOString().slice(0, 10), mm: DAILY_MM });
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

/** Real Ed25519 seeds with derived pubkeys: the signatures are genuine. */
function localSigners(): {
  endpoints: Array<{ url: string; signer: string }>;
  localKeys: Map<string, string>;
} {
  const endpoints: Array<{ url: string; signer: string }> = [];
  const localKeys = new Map<string, string>();
  for (let index = 0; index < 3; index += 1) {
    const seed = Keypair.random().rawSecretKey();
    const seedHex = Buffer.from(seed).toString("hex");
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

describe("trigger flow", () => {
  it("onboards a cooperative to an active on-chain batch", async () => {
    const invite = await api.app.inject({
      method: "POST",
      url: "/api/ops/invites",
      headers: api.opsAuth,
      payload: { email: "demo-agent@shambashield.test" },
    });
    expect(invite.statusCode).toBe(201);
    const { code } = invite.json() as { code: string };
    const login = await api.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "demo-agent@shambashield.test", code },
    });
    expect(login.statusCode).toBe(200);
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
        seasonName: "E2E Trigger Rains",
        gridCellId: GRID_CELL,
        timezone: "Africa/Nairobi",
        seasonStart: SEASON_START,
        seasonEnd: SEASON_END,
        evaluationAt: "2027-06-15T23:59:59Z",
        thresholdMmX100: 8000,
        payoutAmountStroops: "100000000",
        premiumStroops: "0",
      },
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json() as {
      batch: {
        id: string;
        merkleRoot: string;
        totalLiabilityStroops: string;
        evaluationAt: string;
        thresholdMmX100: number;
      };
    };
    batchId = createdBody.batch.id;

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
    const synced = await e2eSyncEvents(setup.db, [
      {
        ledger: 100,
        topic: e2eTopic("batch_created"),
        value: e2eMapValue({
          batch_id: nativeToScVal(ONCHAIN_BATCH_ID, { type: "u64" }),
          org_ref: nativeToScVal(Buffer.from(orgRef, "hex"), { type: "bytes" }),
          grid_ref: nativeToScVal(Buffer.from(gridRef, "hex"), { type: "bytes" }),
          liability: nativeToScVal(BigInt(createdBody.batch.totalLiabilityStroops), {
            type: "i128",
          }),
          merkle_root: nativeToScVal(Buffer.from(createdBody.batch.merkleRoot, "hex"), {
            type: "bytes",
          }),
          evaluation_ts: nativeToScVal(
            BigInt(Math.floor(new Date(createdBody.batch.evaluationAt).getTime() / 1000)),
            { type: "u64" },
          ),
          threshold_mm_x100: nativeToScVal(createdBody.batch.thresholdMmX100, {
            type: "u32",
          }),
        }),
        txHash: "a".repeat(64),
      },
    ]);
    expect(synced).toStrictEqual({ handled: 1, skipped: 0 });
  });

  it("evaluates drought from real snapshot files", async () => {
    await writeSnapshot("chirps", CHIRPS_DATASET_VERSION);
    await writeSnapshot("nasa-power", NASA_POWER_DATASET_VERSION);
    await setup.db
      .update(coverBatches)
      .set({
        seasonStartTs: new Date(SEASON_START),
        seasonEndTs: new Date(SEASON_END),
        evaluationTs: new Date(EVALUATION_TS),
      })
      .where(eq(coverBatches.id, batchId));

    const result = await runWeatherEvaluate(batchId, {
      store: drizzleWeatherStore(setup.db),
      primary: createChirpsProvider(snapshotDir),
      check: createNasaPowerProvider(snapshotDir),
      now: () => EVALUATE_NOW,
    });
    expect(result.primaryTriggered).toBe(true);
    expect(result.checkTriggered).toBe(true);
    expect(result.outcomesAgree).toBe(true);
    expect(result.escalated).toBe(false);
    expect(result.storedRoles).toStrictEqual(["primary", "check"]);
  });

  it("collects genuine oracle signatures and proposes on chain", async () => {
    const { endpoints, localKeys } = localSigners();
    const keeper = Keypair.random();
    const submitter = e2eSubmitServer("f");
    const result = await runOraclePropose(batchId, {
      store: drizzleProposalStore(setup.db),
      poolClient: { getBatch: async () => ({ status: "Active" }) } as never,
      txServer: e2eTxServer(),
      submitServer: submitter.server,
      stellarConfig: e2eStellarConfig(),
      network: "testnet",
      keeperAddress: keeper.publicKey(),
      keeperKeypair: keeper,
      signerEndpoints: endpoints,
      localKeys,
      now: () => PROPOSE_NOW,
    });
    expect(result.proposed).toBe(true);
    expect(result.txHash).toMatch(/^[0-9a-f]{64}$/i);

    const proposal = await drizzleProposalStore(setup.db).loadProposal(batchId);
    expect(proposal?.txHash).toBe(result.txHash);
    expect(proposal?.rainfallMmX100).toBe(4600);
    expect(proposal?.signatures).toHaveLength(2);
    dataHash = proposal?.dataHash ?? "";
    expect(dataHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("records the challenge window from the chain event", async () => {
    const synced = await e2eSyncEvents(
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
    expect(synced).toStrictEqual({ handled: 1, skipped: 0 });

    const detail = await api.app.inject({
      method: "GET",
      url: `/api/batches/${batchId}`,
      headers: sessionAuth(),
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json() as {
      proposal: { challengeDeadline: string | null; status: string };
    };
    expect(body.proposal.status).toBe("proposed");
    expect(body.proposal.challengeDeadline).toBe(
      new Date(DEADLINE_SECS * 1000).toISOString(),
    );
  });

  it("finalizes after the window and syncs the trigger", async () => {
    const keeper = Keypair.random();
    const submitter = e2eSubmitServer("c");
    const result = await runFinalizeReady(batchId, {
      store: drizzleProposalStore(setup.db),
      poolClient: {
        getBatch: async () =>
          ({ status: "Proposed", challengeDeadline: BigInt(DEADLINE_SECS) }) as never,
      },
      txServer: e2eTxServer(),
      submitServer: submitter.server,
      stellarConfig: e2eStellarConfig(),
      keeperAddress: keeper.publicKey(),
      keeperKeypair: keeper,
      now: () => FINALIZE_NOW,
    });
    expect(result.finalized).toBe(true);

    const synced = await e2eSyncEvents(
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
    expect(synced).toStrictEqual({ handled: 1, skipped: 0 });

    const detail = await api.app.inject({
      method: "GET",
      url: `/api/batches/${batchId}`,
      headers: sessionAuth(),
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json() as {
      batch: { status: string; onchainBatchId: string | null };
      proposal: { status: string };
      resolution: { outcome: string; method: string; evidenceHash: string } | null;
    };
    expect(body.batch.status).toBe("triggered");
    expect(body.batch.onchainBatchId).toBe("7");
    expect(body.proposal.status).toBe("finalized");
    expect(body.resolution?.outcome).toBe("triggered");
    expect(body.resolution?.method).toBe("oracle_finalized");
    expect(body.resolution?.evidenceHash).toBe(dataHash);
  });
});
