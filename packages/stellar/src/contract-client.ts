import { rpc } from "@stellar/stellar-sdk";
import {
  batchKey,
  claimedKey,
  configKey,
  decodeBatch,
  decodeConfig,
  decodeNextBatchId,
  decodeReservedLiability,
  decodeSacBalance,
  entryDataValue,
  findInstanceEntry,
  nextBatchIdKey,
  reservedLiabilityKey,
  sacBalanceKey,
  type OnChainBatch,
  type OnChainConfig,
} from "./bindings/cover-pool.ts";
import { ScValDecodeError } from "./scval.ts";
import { isContractId, type StellarConfig } from "./config.ts";

export type ContractReadErrorCode =
  | "CONTRACT_NOT_CONFIGURED"
  | "USDC_NOT_CONFIGURED"
  | "CONTRACT_NOT_FOUND"
  | "MALFORMED_STATE"
  | "ACCOUNTING_MISMATCH"
  | "RPC_ERROR";

export class ContractReadError extends Error {
  readonly code: ContractReadErrorCode;

  constructor(code: ContractReadErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ContractReadError";
    this.code = code;
  }
}

/** Minimal RPC surface the client needs. Real servers and test fakes both satisfy it. */
export type LedgerReader = Pick<rpc.Server, "getContractData" | "getContractInstance">;

export interface PoolState {
  readonly config: OnChainConfig;
  readonly reservedLiability: bigint;
  readonly nextBatchId: bigint;
  /** USDC stroops held by the contract. Zero when the pool was never funded. */
  readonly poolBalance: bigint;
  /** True when the issuer froze the pool's USDC balance. */
  readonly usdcFrozen: boolean;
  /** poolBalance minus reservedLiability. Reading fails closed when negative. */
  readonly freeCapital: bigint;
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === 404
  );
}

/**
 * Read-only CoverPool client. Reads go straight to Soroban RPC ledger
 * entries, so no funded source account is needed for reads.
 */
export class CoverPoolClient {
  readonly config: StellarConfig;
  readonly server: LedgerReader;

  constructor(config: StellarConfig, server?: LedgerReader) {
    this.config = config;
    this.server = server ?? new rpc.Server(config.rpcUrl);
  }

  requireContractId(): string {
    const contractId = this.config.coverPoolContractId;
    if (!contractId || !isContractId(contractId)) {
      throw new ContractReadError(
        "CONTRACT_NOT_CONFIGURED",
        "COVER_POOL_CONTRACT_ID is not a valid contract address.",
      );
    }
    return contractId;
  }

  requireUsdcSacAddress(): string {
    const usdc = this.config.usdcSacAddress;
    if (!usdc || !isContractId(usdc)) {
      throw new ContractReadError(
        "USDC_NOT_CONFIGURED",
        "USDC_SAC_ADDRESS is not a valid contract address.",
      );
    }
    return usdc;
  }

  private lookupError(error: unknown, what: string): ContractReadError {
    if (isNotFound(error)) {
      return new ContractReadError(
        "CONTRACT_NOT_FOUND",
        `${what} not found on ${this.config.network}.`,
        { cause: error },
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new ContractReadError("RPC_ERROR", `failed to read ${what}: ${detail}`, {
      cause: error,
    });
  }

  private malformed(error: unknown): ContractReadError {
    const detail = error instanceof Error ? error.message : String(error);
    return new ContractReadError("MALFORMED_STATE", detail, { cause: error });
  }

  /**
   * Read pool accounting: config, reserved liability, next batch ID, and
   * the USDC balance held by the contract. Throws ACCOUNTING_MISMATCH
   * when reserved liability exceeds the balance.
   */
  async getPoolState(): Promise<PoolState> {
    const contractId = this.requireContractId();
    const usdc = this.requireUsdcSacAddress();

    let instance;
    try {
      instance = await this.server.getContractInstance(contractId);
    } catch (error) {
      throw this.lookupError(error, `contract ${contractId}`);
    }
    let config: OnChainConfig;
    let reservedLiability: bigint;
    let nextBatchId: bigint;
    try {
      const configVal = findInstanceEntry(instance, configKey());
      const reservedVal = findInstanceEntry(instance, reservedLiabilityKey());
      const nextVal = findInstanceEntry(instance, nextBatchIdKey());
      if (!configVal || !reservedVal || !nextVal) {
        throw new ScValDecodeError(
          "instance storage is missing Config, ReservedLiability, or NextBatchId.",
        );
      }
      config = decodeConfig(configVal);
      reservedLiability = decodeReservedLiability(reservedVal);
      nextBatchId = decodeNextBatchId(nextVal);
    } catch (error) {
      throw this.malformed(error);
    }

    let poolBalance = 0n;
    let usdcFrozen = false;
    try {
      const entry = await this.server.getContractData(
        usdc,
        sacBalanceKey(contractId),
        rpc.Durability.Persistent,
      );
      const balance = decodeSacBalance(entryDataValue(entry.val, "pool USDC balance"));
      poolBalance = balance.amount;
      usdcFrozen = !balance.authorized;
    } catch (error) {
      if (error instanceof ScValDecodeError) {
        throw this.malformed(error);
      }
      if (!isNotFound(error)) {
        throw this.lookupError(error, `USDC balance for ${contractId}`);
      }
    }

    const freeCapital = poolBalance - reservedLiability;
    if (freeCapital < 0n) {
      throw new ContractReadError(
        "ACCOUNTING_MISMATCH",
        `reserved liability exceeds pool balance (reserved=${reservedLiability}, balance=${poolBalance}).`,
        { cause: undefined },
      );
    }
    return { config, reservedLiability, nextBatchId, poolBalance, usdcFrozen, freeCapital };
  }

  /** Read one batch. Returns null when the batch does not exist. */
  async getBatch(batchId: bigint): Promise<OnChainBatch | null> {
    const contractId = this.requireContractId();
    const key = batchKey(batchId);
    let entry;
    try {
      entry = await this.server.getContractData(contractId, key, rpc.Durability.Persistent);
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw this.lookupError(error, `batch ${batchId}`);
    }
    try {
      return decodeBatch(entryDataValue(entry.val, `batch ${batchId}`));
    } catch (error) {
      throw this.malformed(error);
    }
  }

  /** Check a claim marker. True when the leaf was already paid. */
  async isClaimed(leafHash: string): Promise<boolean> {
    const contractId = this.requireContractId();
    const key = claimedKey(leafHash);
    try {
      await this.server.getContractData(contractId, key, rpc.Durability.Persistent);
      return true;
    } catch (error) {
      if (isNotFound(error)) {
        return false;
      }
      throw this.lookupError(error, "claim marker");
    }
  }
}
