import { fileURLToPath } from "node:url";
import { isAbsolute, resolve } from "node:path";
import { Address, Horizon, Keypair, Networks, rpc } from "@stellar/stellar-sdk";
import type { Database } from "@shambashield/db";
import {
  CoverPoolClient,
  isContractId,
  networkPassphraseFor,
  type StellarConfig,
} from "@shambashield/stellar";
import { z } from "zod";
import { drizzleAlertStore } from "./chain/alert-store.ts";
import { drizzleChainTxStore } from "./chain/idempotency.ts";
import { drizzleChainSyncStore } from "./chain/store.ts";
import { drizzleReconcileStore } from "./chain/reconcile-store.ts";
import { drizzleJobCandidates } from "./job-candidates.ts";
import type { JobName, JobHandlers } from "./lib/jobs.ts";
import { JOB_NAMES, sweepIds } from "./lib/jobs.ts";
import { runAlertUnresolved } from "./jobs/alert-unresolved.ts";
import { runCashoutPoll } from "./jobs/cashout-poll.ts";
import { runCashoutSubmit } from "./jobs/cashout-submit.ts";
import { runChainSync } from "./jobs/chain-sync.ts";
import { runClaimKeeper } from "./jobs/claim-keeper.ts";
import { runFinalizeReady } from "./jobs/finalize-ready.ts";
import { runMaintenance } from "./jobs/maintenance.ts";
import { runOraclePropose } from "./jobs/oracle-propose.ts";
import { runReencryptPii } from "./jobs/reencrypt-pii.ts";
import { runReconcile } from "./jobs/reconcile.ts";
import { runWeatherEvaluate } from "./jobs/weather-evaluate.ts";
import type { AnchorAdapter } from "./payouts/anchor-adapter.ts";
import { drizzleCashoutStore } from "./payouts/cashout-store.ts";
import {
  createHttpAnchorAdapter,
  parseAnchorBaseUrl,
} from "./payouts/http-anchor-adapter.ts";
import { drizzleClaimKeeperStore } from "./payouts/store.ts";
import type { OracleSignerEndpoint } from "./oracle/signer-client.ts";
import type { WorkerEnv } from "./env.ts";
import { createChirpsProvider } from "./weather/chirps.ts";
import { createLiveChirpsProvider } from "./weather/live-chirps.ts";
import { createLiveNasaPowerProvider } from "./weather/live-nasa-power.ts";
import { createNasaPowerProvider } from "./weather/nasa-power.ts";
import { drizzleProposalStore, drizzleWeatherStore } from "./weather/store.ts";

export type JobHandler = (data: unknown) => Promise<unknown>;

export class WorkerConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkerConfigError";
  }
}

export interface AnchorSettings {
  provider: string;
  baseUrl: string;
  apiKey: string;
  webhookSecret: string;
}

export interface WorkerSettings {
  stellar: StellarConfig;
  keeper: Keypair | null;
  keeperAddress: string | null;
  signerEndpoints: OracleSignerEndpoint[] | null;
  anchor: AnchorSettings | null;
  snapshotDir: string;
  horizonUrl: string;
}

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEFAULT_HORIZON_URL = "https://horizon-testnet.stellar.org";
const SWEEP_LIMIT = 25;
const HEX64 = /^[0-9a-fA-F]{64}$/;
const G_ADDRESS = /^G[A-Z2-7]{55}$/;

const batchPayloadSchema = z.object({ batchId: z.string().uuid() });
const claimPayloadSchema = z.object({ claimId: z.string().uuid() });

/** Build typed worker settings from env. Bad explicit values fail at startup. */
export function buildWorkerSettings(env: WorkerEnv): WorkerSettings {
  if (env.STELLAR_NETWORK_PASSPHRASE === Networks.PUBLIC) {
    throw new WorkerConfigError("Worker refuses the Stellar Mainnet network passphrase.");
  }
  if (env.COVER_POOL_CONTRACT_ID && !isContractId(env.COVER_POOL_CONTRACT_ID)) {
    throw new WorkerConfigError(
      "COVER_POOL_CONTRACT_ID is not a valid contract address.",
    );
  }
  if (env.USDC_SAC_ADDRESS && !isContractId(env.USDC_SAC_ADDRESS)) {
    throw new WorkerConfigError("USDC_SAC_ADDRESS is not a valid contract address.");
  }
  const stellar: StellarConfig = {
    network: env.STELLAR_NETWORK,
    rpcUrl: env.STELLAR_RPC_URL,
    networkPassphrase:
      env.STELLAR_NETWORK_PASSPHRASE ?? networkPassphraseFor(env.STELLAR_NETWORK),
    coverPoolContractId: env.COVER_POOL_CONTRACT_ID ?? null,
    usdcSacAddress: env.USDC_SAC_ADDRESS ?? null,
  };

  let keeper: Keypair | null = null;
  if (env.KEEPER_SECRET) {
    try {
      keeper = Keypair.fromSecret(env.KEEPER_SECRET);
    } catch {
      throw new WorkerConfigError("KEEPER_SECRET is not a valid Stellar secret key.");
    }
  }
  if (env.KEEPER_ADDRESS) {
    try {
      Address.fromString(env.KEEPER_ADDRESS);
    } catch {
      throw new WorkerConfigError("KEEPER_ADDRESS is not a valid Stellar address.");
    }
    if (keeper && env.KEEPER_ADDRESS !== keeper.publicKey()) {
      throw new WorkerConfigError("KEEPER_ADDRESS does not match KEEPER_SECRET.");
    }
  }
  if (env.KEEPER_ADDRESS && !G_ADDRESS.test(env.KEEPER_ADDRESS)) {
    throw new WorkerConfigError("KEEPER_ADDRESS must be a G-address.");
  }
  const keeperAddress = env.KEEPER_ADDRESS ?? keeper?.publicKey() ?? null;

  const pairs = [
    { url: env.ORACLE_SIGNER_1_URL, key: env.ORACLE_SIGNER_1_KEY },
    { url: env.ORACLE_SIGNER_2_URL, key: env.ORACLE_SIGNER_2_KEY },
    { url: env.ORACLE_SIGNER_3_URL, key: env.ORACLE_SIGNER_3_KEY },
  ];
  const hasAnySigner = pairs.some((pair) => pair.url !== undefined || pair.key !== undefined);
  let signerEndpoints: OracleSignerEndpoint[] | null = null;
  if (hasAnySigner) {
    if (pairs.some((pair) => pair.url === undefined || pair.key === undefined)) {
      throw new WorkerConfigError(
        "Set all three oracle signer URLs and keys together, or leave all six blank.",
      );
    }
    signerEndpoints = pairs.map((pair, index) => {
      if (!pair.url || !pair.key || !HEX64.test(pair.key)) {
        throw new WorkerConfigError(
          `ORACLE_SIGNER_${index + 1}_KEY must be 64 hex characters.`,
        );
      }
      return { url: pair.url, signer: pair.key.toLowerCase() };
    });
    if (new Set(signerEndpoints.map((entry) => entry.signer)).size !== signerEndpoints.length) {
      throw new WorkerConfigError("Oracle signer keys must be three distinct keys.");
    }
  }

  const anchorValues = {
    provider: env.ANCHOR_PROVIDER,
    baseUrl: env.ANCHOR_BASE_URL,
    apiKey: env.ANCHOR_API_KEY,
    webhookSecret: env.ANCHOR_WEBHOOK_SECRET,
  };
  const anchorSetCount = Object.values(anchorValues).filter(
    (value) => value !== undefined,
  ).length;
  let anchor: AnchorSettings | null = null;
  if (anchorSetCount > 0) {
    if (anchorSetCount < 4) {
      throw new WorkerConfigError(
        "Set ANCHOR_PROVIDER, ANCHOR_BASE_URL, ANCHOR_API_KEY, and ANCHOR_WEBHOOK_SECRET together, or leave all four blank.",
      );
    }
    for (const [name, value] of [
      ["ANCHOR_PROVIDER", anchorValues.provider],
      ["ANCHOR_API_KEY", anchorValues.apiKey],
      ["ANCHOR_WEBHOOK_SECRET", anchorValues.webhookSecret],
    ] as const) {
      if (!value || value.trim() === "") {
        throw new WorkerConfigError(`${name} must not be blank.`);
      }
    }
    if (anchorValues.provider!.trim().length > 64) {
      throw new WorkerConfigError("ANCHOR_PROVIDER must be 64 characters or fewer.");
    }
    try {
      parseAnchorBaseUrl(anchorValues.baseUrl!, env.STELLAR_NETWORK);
    } catch (error) {
      throw new WorkerConfigError(error instanceof Error ? error.message : String(error));
    }
    anchor = {
      provider: anchorValues.provider!.trim(),
      baseUrl: anchorValues.baseUrl!,
      apiKey: anchorValues.apiKey!,
      webhookSecret: anchorValues.webhookSecret!,
    };
  }

  return {
    stellar,
    keeper,
    keeperAddress,
    signerEndpoints,
    anchor,
    snapshotDir: isAbsolute(env.WEATHER_SNAPSHOT_DIR)
      ? env.WEATHER_SNAPSHOT_DIR
      : resolve(REPO_ROOT, env.WEATHER_SNAPSHOT_DIR),
    horizonUrl: env.HORIZON_URL ?? DEFAULT_HORIZON_URL,
  };
}

function requireKeeper(settings: WorkerSettings, job: string): Keypair {
  if (!settings.keeper) {
    throw new WorkerConfigError(`KEEPER_SECRET is required for ${job}.`);
  }
  return settings.keeper;
}

function requireSigners(settings: WorkerSettings): OracleSignerEndpoint[] {
  if (!settings.signerEndpoints) {
    throw new WorkerConfigError(
      "ORACLE_SIGNER_1..3 URL and KEY are required for oracle-propose.",
    );
  }
  return settings.signerEndpoints;
}

function requireKeeperAddress(settings: WorkerSettings, job: string): string {
  if (!settings.keeperAddress) {
    throw new WorkerConfigError(`KEEPER_ADDRESS or KEEPER_SECRET is required for ${job}.`);
  }
  return settings.keeperAddress;
}

function requireContract(settings: WorkerSettings, job: string): string {
  if (!settings.stellar.coverPoolContractId) {
    throw new WorkerConfigError(`COVER_POOL_CONTRACT_ID is required for ${job}.`);
  }
  return settings.stellar.coverPoolContractId;
}

function requireAnchor(settings: WorkerSettings, job: string): AnchorAdapter {
  if (!settings.anchor) {
    throw new WorkerConfigError(
      `ANCHOR_PROVIDER, ANCHOR_BASE_URL, ANCHOR_API_KEY, and ANCHOR_WEBHOOK_SECRET are required for ${job}.`,
    );
  }
  return createHttpAnchorAdapter({
    ...settings.anchor,
    network: settings.stellar.network,
  });
}

function parseBatchId(data: unknown): string | null {
  if (data === null || data === undefined) {
    return null;
  }
  return batchPayloadSchema.parse(data).batchId;
}

function parseClaimId(data: unknown): string | null {
  if (data === null || data === undefined) {
    return null;
  }
  return claimPayloadSchema.parse(data).claimId;
}

/** Build the real job handlers backed by PostgreSQL, RPC, and local snapshots. */
export function buildJobHandlers(db: Database, env: WorkerEnv): JobHandlers {
  const settings = buildWorkerSettings(env);
  const now = () => new Date();

  const candidates = drizzleJobCandidates(db);
  const weatherStore = drizzleWeatherStore(db);
  const proposalStore = drizzleProposalStore(db);
  const chainStore = drizzleChainSyncStore(db);
  const chainTxStore = drizzleChainTxStore(db);
  const claimStore = drizzleClaimKeeperStore(db);
  const cashoutStore = drizzleCashoutStore(db);
  const reconcileStore = drizzleReconcileStore(db);
  const alertStore = drizzleAlertStore(db);

  const liveWeather =
    env.WEATHER_MODE === "live"
      ? { timeoutMs: env.WEATHER_HTTP_TIMEOUT_MS }
      : null;
  const primary = liveWeather
    ? createLiveChirpsProvider(settings.snapshotDir, liveWeather)
    : createChirpsProvider(settings.snapshotDir);
  const check = liveWeather
    ? createLiveNasaPowerProvider(settings.snapshotDir, liveWeather)
    : createNasaPowerProvider(settings.snapshotDir);
  const poolClient = new CoverPoolClient(settings.stellar);
  const rpcServer = new rpc.Server(settings.stellar.rpcUrl);
  const horizon = new Horizon.Server(settings.horizonUrl);
  const accountServer = {
    getAccount: async (address: string) => {
      const account = await horizon.loadAccount(address);
      return {
        balances: account.balances.map((balance) => ({
          assetType: balance.asset_type,
          balance: "balance" in balance ? String(balance.balance) : undefined,
        })),
      };
    },
  };

  const weather: JobHandler = async (data) => {
    const batchId = parseBatchId(data);
    const ids = batchId ? [batchId] : await candidates.dueWeatherBatches(now(), SWEEP_LIMIT);
    const outcome = await sweepIds(JOB_NAMES.weatherEvaluate, ids, (id) =>
      runWeatherEvaluate(id, { store: weatherStore, primary, check, now }),
    );
    return { action: "swept", batches: outcome.processed, failed: outcome.failed };
  };

  const oraclePropose: JobHandler = async (data) => {
    const batchId = parseBatchId(data);
    const ids = batchId ? [batchId] : await candidates.proposalBatches(now(), SWEEP_LIMIT);
    if (ids.length === 0) {
      return { action: "swept", batches: 0 };
    }
    requireContract(settings, "oracle-propose");
    const keeper = requireKeeper(settings, "oracle-propose");
    const signerEndpoints = requireSigners(settings);
    const outcome = await sweepIds(JOB_NAMES.oraclePropose, ids, (id) =>
      runOraclePropose(id, {
        store: proposalStore,
        poolClient,
        txServer: rpcServer,
        submitServer: rpcServer,
        stellarConfig: settings.stellar,
        network: settings.stellar.network,
        keeperAddress: keeper.publicKey(),
        keeperKeypair: keeper,
        signerEndpoints,
        chainStore: chainTxStore,
        now,
      }),
    );
    return { action: "swept", batches: outcome.processed, failed: outcome.failed };
  };

  const finalizeReady: JobHandler = async (data) => {
    const batchId = parseBatchId(data);
    const ids = batchId ? [batchId] : await candidates.finalizeBatches(SWEEP_LIMIT);
    if (ids.length === 0) {
      return { action: "swept", batches: 0 };
    }
    requireContract(settings, "finalize-ready");
    const keeper = requireKeeper(settings, "finalize-ready");
    const outcome = await sweepIds(JOB_NAMES.finalizeReady, ids, (id) =>
      runFinalizeReady(id, {
        store: proposalStore,
        poolClient,
        txServer: rpcServer,
        submitServer: rpcServer,
        stellarConfig: settings.stellar,
        keeperAddress: keeper.publicKey(),
        keeperKeypair: keeper,
        chainStore: chainTxStore,
        now,
      }),
    );
    return { action: "swept", batches: outcome.processed, failed: outcome.failed };
  };

  const chainSync: JobHandler = async () => {
    const contractId = requireContract(settings, "chain-sync");
    return runChainSync({
      store: chainStore,
      server: rpcServer,
      network: settings.stellar.network,
      contractId,
      now,
    });
  };

  const claimKeeper: JobHandler = async (data) => {
    const batchId = parseBatchId(data);
    const ids = batchId ? [batchId] : await candidates.triggeredBatches(SWEEP_LIMIT);
    if (ids.length === 0) {
      return { action: "swept", batches: 0 };
    }
    requireContract(settings, "claim-keeper");
    const keeper = requireKeeper(settings, "claim-keeper");
    const outcome = await sweepIds(JOB_NAMES.claimKeeper, ids, (id) =>
      runClaimKeeper({
        store: claimStore,
        client: poolClient,
        config: settings.stellar,
        keeper,
        submitServer: rpcServer,
        chainStore: chainTxStore,
        batchId: id,
        now,
      }),
    );
    return { action: "swept", batches: outcome.processed, failed: outcome.failed };
  };

  const cashoutSubmit: JobHandler = async (data) => {
    const claimId = parseClaimId(data);
    const ids = claimId ? [claimId] : await candidates.cashoutClaimIds(SWEEP_LIMIT);
    if (ids.length === 0) {
      return { action: "swept", claims: 0 };
    }
    const adapter = requireAnchor(settings, "cashout-submit");
    const outcome = await sweepIds(JOB_NAMES.cashoutSubmit, ids, (id) =>
      runCashoutSubmit({ store: cashoutStore, adapter, claimId: id }),
    );
    return { action: "swept", claims: outcome.processed, failed: outcome.failed };
  };

  const cashoutPoll: JobHandler = async (data) => {
    const batchId = parseBatchId(data);
    const ids = batchId
      ? [batchId]
      : await candidates.pendingCashoutBatchIds(SWEEP_LIMIT);
    if (ids.length === 0) {
      return { action: "swept", batches: 0 };
    }
    const adapter = requireAnchor(settings, "cashout-poll");
    const outcome = await sweepIds(JOB_NAMES.cashoutPoll, ids, (id) =>
      runCashoutPoll({ store: cashoutStore, adapter, batchId: id }),
    );
    return { action: "swept", batches: outcome.processed, failed: outcome.failed };
  };

  const reconcile: JobHandler = async () => {
    const result = await runReconcile({ store: reconcileStore, client: poolClient, now });
    return {
      action: result.action,
      date: result.date,
      status: result.status,
      difference: result.difference.toString(),
    };
  };

  const maintenance: JobHandler = async () => runMaintenance(db, now());

  const reencryptPii: JobHandler = async () => {
    const result = await runReencryptPii(db);
    return {
      action: result.reencrypted > 0 ? "reencrypted" : "clean",
      ...result,
    };
  };

  const alertUnresolved: JobHandler = async () => {
    requireContract(settings, "alert-unresolved");
    const keeperAddress = requireKeeperAddress(settings, "alert-unresolved");
    return runAlertUnresolved({
      store: alertStore,
      client: poolClient,
      accountServer,
      keeperAddress,
      now,
    });
  };

  return {
    [JOB_NAMES.weatherEvaluate]: weather,
    [JOB_NAMES.oraclePropose]: oraclePropose,
    [JOB_NAMES.finalizeReady]: finalizeReady,
    [JOB_NAMES.chainSync]: chainSync,
    [JOB_NAMES.claimKeeper]: claimKeeper,
    [JOB_NAMES.cashoutSubmit]: cashoutSubmit,
    [JOB_NAMES.cashoutPoll]: cashoutPoll,
    [JOB_NAMES.reconcile]: reconcile,
    [JOB_NAMES.alertUnresolved]: alertUnresolved,
    [JOB_NAMES.maintenance]: maintenance,
    [JOB_NAMES.reencryptPii]: reencryptPii,
  } satisfies Record<JobName, JobHandler>;
}
