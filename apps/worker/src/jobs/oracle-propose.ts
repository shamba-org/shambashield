import {
  MANUAL_FALLBACK_GRACE_SECS,
  toUnixSeconds,
  type Hex32,
} from "@shambashield/shared";
import {
  buildProposeObservationTx,
  type CoverPoolClient,
  type ProposeObservationTxInput,
  type StellarConfig,
  type StellarNetwork,
  type TxServer,
} from "@shambashield/stellar";
import type { Keypair, rpc } from "@stellar/stellar-sdk";
import { idempotencyKey } from "../lib/jobs.ts";
import type { ChainSubmitInput, SubmitDeps } from "../chain/submit.ts";
import {
  submitWithChainIdempotency,
  type ChainTransactionStore,
} from "../chain/idempotency.ts";
import {
  canonicalObservationRecord,
  computeObservationHash,
  hashObservationRecord,
} from "../oracle/payload.ts";
import { decideProposal } from "../oracle/policy.ts";
import {
  requestOracleSignatures,
  SignerError,
  type CollectedSignature,
  type OracleSignerEndpoint,
} from "../oracle/signer-client.ts";
import type { ObservationRow, ProposalRecord, ProposalStore } from "../weather/store.ts";

export function oracleProposeKey(batchId: string): string {
  return idempotencyKey("proposal", batchId);
}

export type ProposeErrorCode =
  | "NOT_CONFIGURED"
  | "BATCH_NOT_FOUND"
  | "BATCH_NOT_READY"
  | "PROPOSAL_WINDOW_CLOSED"
  | "NEEDS_EVALUATION"
  | "SIGNERS_UNAVAILABLE"
  | "BUILD_FAILED"
  | "SUBMIT_FAILED";

export class ProposeError extends Error {
  readonly code: ProposeErrorCode;

  constructor(code: ProposeErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ProposeError";
    this.code = code;
  }
}

export interface ProposeResult {
  batchId: string;
  proposed: boolean;
  duplicate: boolean;
  txHash: string | null;
  payloadHash: Hex32 | null;
  reason: "manual-review" | null;
}

export interface OracleProposeDeps {
  store: ProposalStore;
  poolClient: Pick<CoverPoolClient, "getBatch">;
  txServer: TxServer;
  submitServer: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  stellarConfig: StellarConfig;
  network: StellarNetwork;
  keeperAddress: string;
  keeperKeypair: Keypair;
  signerEndpoints: readonly OracleSignerEndpoint[];
  localKeys?: ReadonlyMap<string, string>;
  signerFetch?: typeof fetch;
  buildProposalTx?: (
    input: ProposeObservationTxInput,
    config: StellarConfig,
    server?: TxServer,
  ) => Promise<string>;
  submitTx?: (input: ChainSubmitInput, deps: SubmitDeps) => Promise<{ hash: string; ledger: number }>;
  chainStore?: ChainTransactionStore;
  now?: () => Date;
  poll?: { pollIntervalMs?: number; confirmTimeoutMs?: number };
}

function encodeSignature(entry: CollectedSignature): string {
  return `${entry.signer}:${entry.signature}`;
}

function decodeSignature(encoded: string): CollectedSignature {
  const [signer, signature] = encoded.split(":");
  if (!signer || !signature || !/^[0-9a-f]{64}$/.test(signer) || !/^[0-9a-f]{128}$/.test(signature)) {
    throw new RangeError("stored signature is malformed.");
  }
  return { signer: signer as Hex32, signature };
}

/** Collect two of three oracle signatures and submit one proposal. */
export async function runOraclePropose(
  batchId: string,
  deps: OracleProposeDeps,
): Promise<ProposeResult> {
  const now = deps.now?.() ?? new Date();
  const contractId = deps.stellarConfig.coverPoolContractId;
  if (!contractId) {
    throw new ProposeError("NOT_CONFIGURED", "COVER_POOL_CONTRACT_ID is not configured.");
  }
  const batch = await deps.store.loadBatchForWeather(batchId);
  if (!batch) {
    throw new ProposeError("BATCH_NOT_FOUND", `batch ${batchId} not found.`);
  }
  if (batch.status !== "active") {
    throw new ProposeError("BATCH_NOT_READY", `batch ${batchId} is ${batch.status}, not active.`);
  }
  if (batch.onchainBatchId === null) {
    throw new ProposeError("BATCH_NOT_READY", `batch ${batchId} is not on chain yet.`);
  }
  if (now < batch.evaluationTs) {
    throw new ProposeError("BATCH_NOT_READY", `batch ${batchId} evaluates in the future.`);
  }
  const fallbackDeadlineMs =
    batch.evaluationTs.getTime() + MANUAL_FALLBACK_GRACE_SECS * 1000;
  if (now.getTime() > fallbackDeadlineMs) {
    throw new ProposeError(
      "PROPOSAL_WINDOW_CLOSED",
      `batch ${batchId} passed its proposal window; resolve it by manual fallback.`,
    );
  }
  const onchainBatchId = batch.onchainBatchId;

  const buildTx = deps.buildProposalTx ?? buildProposeObservationTx;

  const existing = await deps.store.loadProposal(batchId);
  if (existing?.txHash) {
    const payloadHash = await computeObservationHash({
      contractId,
      batchId: onchainBatchId,
      rainfallMmX100: existing.rainfallMmX100,
      dataHash: existing.dataHash as Hex32,
      observedAt: BigInt(toUnixSeconds(existing.observedAt)),
    });
    return {
      batchId,
      proposed: true,
      duplicate: true,
      txHash: existing.txHash,
      payloadHash,
      reason: null,
    };
  }

  const observations = await deps.store.loadObservations(batchId);
  const primary = observations.find((row) => row.role === "primary");
  const check = observations.find((row) => row.role === "check");
  if (!primary || !check) {
    throw new ProposeError(
      "NEEDS_EVALUATION",
      `batch ${batchId} has no stored evaluation; run weather-evaluate first.`,
    );
  }
  if (
    primary.observedDays < primary.expectedDays ||
    check.observedDays < check.expectedDays
  ) {
    return {
      batchId,
      proposed: false,
      duplicate: false,
      txHash: null,
      payloadHash: null,
      reason: "manual-review",
    };
  }
  const decision = decideProposal(primary.rainfallMmX100, check.rainfallMmX100, batch.thresholdMmX100);
  if (decision === "manual-review") {
    return {
      batchId,
      proposed: false,
      duplicate: false,
      txHash: null,
      payloadHash: null,
      reason: "manual-review",
    };
  }

  let onchain;
  try {
    onchain = await deps.poolClient.getBatch(onchainBatchId);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ProposeError("BATCH_NOT_READY", `on-chain check failed: ${detail}`, { cause: error });
  }
  if (!onchain || onchain.status !== "Active") {
    throw new ProposeError(
      "BATCH_NOT_READY",
      `on-chain batch ${onchainBatchId} is ${onchain?.status ?? "missing"}, not Active.`,
    );
  }

  let proposal: ProposalRecord;
  let payloadHash: Hex32;
  if (existing) {
    proposal = existing;
    payloadHash = await computeObservationHash({
      contractId,
      batchId: onchainBatchId,
      rainfallMmX100: existing.rainfallMmX100,
      dataHash: existing.dataHash as Hex32,
      observedAt: BigInt(toUnixSeconds(existing.observedAt)),
    });
  } else {
    const observedAt = BigInt(toUnixSeconds(now));
    const manifestOf = (row: ObservationRow) => ({
      source: row.source,
      datasetVersion: row.datasetVersion,
      rawUri: row.rawUri,
      rawSha256: row.rawSha256,
      expectedDays: row.expectedDays,
      observedDays: row.observedDays,
      totalMmX100: row.rainfallMmX100,
    });
    const dataHash = hashObservationRecord(
      canonicalObservationRecord({
        contractId,
        batchId: onchainBatchId,
        rainfallMmX100: primary.rainfallMmX100,
        observedAt,
        primary: manifestOf(primary),
        check: manifestOf(check),
      }),
    );
    payloadHash = await computeObservationHash({
      contractId,
      batchId: onchainBatchId,
      rainfallMmX100: primary.rainfallMmX100,
      dataHash,
      observedAt,
    });
    let signatures: CollectedSignature[];
    try {
      signatures = await requestOracleSignatures(
        {
          payloadHash,
          contractId,
          batchId: onchainBatchId.toString(),
          rainfallMmX100: primary.rainfallMmX100,
          dataHash,
          observedAt: observedAt.toString(),
        },
        {
          network: deps.network,
          endpoints: deps.signerEndpoints,
          localKeys: deps.localKeys,
          fetchFn: deps.signerFetch,
        },
      );
    } catch (error) {
      if (error instanceof SignerError) {
        throw new ProposeError("SIGNERS_UNAVAILABLE", error.message, { cause: error });
      }
      throw error;
    }
    const id = await deps.store.saveProposal({
      batchId,
      rainfallMmX100: primary.rainfallMmX100,
      dataHash,
      observedAt: new Date(Number(observedAt) * 1000),
      signatures: signatures.map(encodeSignature),
    });
    const saved = await deps.store.loadProposal(batchId);
    if (!saved || saved.id !== id) {
      throw new ProposeError("SUBMIT_FAILED", `proposal row for batch ${batchId} went missing.`);
    }
    proposal = saved;
  }

  const signatures = proposal.signatures.map(decodeSignature);
  const observedAt = BigInt(toUnixSeconds(proposal.observedAt));
  let unsignedXdr: string;
  try {
    unsignedXdr = await buildTx(
      {
        batchId: onchainBatchId,
        rainfallMmX100: proposal.rainfallMmX100,
        dataHash: proposal.dataHash,
        observedAt,
        signatures,
        sourcePublicKey: deps.keeperAddress,
      },
      deps.stellarConfig,
      deps.txServer,
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ProposeError("BUILD_FAILED", `proposal build failed: ${detail}`, { cause: error });
  }

  let txHash: string;
  try {
    const submitted = await submitWithChainIdempotency(
      {
        kind: "oracle-propose",
        idempotencyKey: oracleProposeKey(batchId),
        unsignedXdr,
      },
      {
        server: deps.submitServer,
        networkPassphrase: deps.stellarConfig.networkPassphrase,
        keypair: deps.keeperKeypair,
        recordHash: async (hash: string) =>
          deps.store.setProposalSubmitted(proposal.id, hash, now),
        pollIntervalMs: deps.poll?.pollIntervalMs,
        confirmTimeoutMs: deps.poll?.confirmTimeoutMs,
      },
      deps.chainStore,
      { entityId: batchId, submitTx: deps.submitTx },
    );
    if (submitted.skipped) {
      if (submitted.status === "confirmed" && submitted.txHash) {
        await deps.store.setProposalSubmitted(proposal.id, submitted.txHash, now);
        await deps.store.setBatchStatus(batchId, "trigger_proposed");
        return {
          batchId,
          proposed: true,
          duplicate: true,
          txHash: submitted.txHash,
          payloadHash,
          reason: null,
        };
      }
      throw new Error(
        `proposal transaction for batch ${batchId} is already ${submitted.status}.`,
      );
    }
    txHash = submitted.txHash;
  } catch (error) {
    if (error instanceof ProposeError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new ProposeError("SUBMIT_FAILED", `proposal submit failed: ${detail}`, { cause: error });
  }

  await deps.store.setBatchStatus(batchId, "trigger_proposed");
  return { batchId, proposed: true, duplicate: false, txHash, payloadHash, reason: null };
}
