import { NotImplementedError } from "@shambashield/shared";
import type { StellarConfig } from "./config.ts";

/**
 * Read-only and write-side CoverPool client.
 *
 * Scaffold status: methods are stubs. Contract bindings must be regenerated
 * from the deployed Wasm after every contract change.
 */
export class CoverPoolClient {
  readonly config: StellarConfig;

  constructor(config: StellarConfig) {
    this.config = config;
  }

  requireContractId(): string {
    if (!this.config.coverPoolContractId) {
      throw new Error("COVER_POOL_CONTRACT_ID is not configured.");
    }
    return this.config.coverPoolContractId;
  }

  async getPoolState(): Promise<never> {
    throw new NotImplementedError("CoverPoolClient.getPoolState");
  }

  async getBatch(_batchId: bigint): Promise<never> {
    throw new NotImplementedError("CoverPoolClient.getBatch");
  }
}
