import { Address, BASE_FEE, Contract, rpc, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { isContractId, type StellarConfig } from "../config.ts";

/** How long the unsigned transaction stays valid for a signer. */
export const UNSIGNED_TX_TIMEOUT_SECS = 300;

export type TxBuildErrorCode = "NOT_CONFIGURED" | "INVALID_INPUT" | "RPC_ERROR" | "SIMULATION_FAILED";

export class TxBuildError extends Error {
  readonly code: TxBuildErrorCode;

  constructor(code: TxBuildErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TxBuildError";
    this.code = code;
  }
}

/** Minimal RPC surface for building. Real servers and test fakes both satisfy it. */
export type TxServer = Pick<rpc.Server, "getAccount" | "prepareTransaction">;

export interface UnsignedTxRequest {
  functionName: string;
  args: xdr.ScVal[];
  /** Account that pays the fee and provides the sequence number. */
  sourcePublicKey: string;
}

/**
 * Build one simulated but unsigned CoverPool invocation and return its
 * XDR. Simulation attaches the footprint and recorded auth entries, so
 * the result is ready for the signer's wallet or keeper key.
 */
export async function buildUnsignedTx(
  request: UnsignedTxRequest,
  config: StellarConfig,
  server?: TxServer,
): Promise<string> {
  const contractId = config.coverPoolContractId;
  if (!contractId || !isContractId(contractId)) {
    throw new TxBuildError("NOT_CONFIGURED", "COVER_POOL_CONTRACT_ID is not configured.");
  }
  try {
    Address.fromString(request.sourcePublicKey);
  } catch {
    throw new TxBuildError("INVALID_INPUT", "sourcePublicKey must be a valid Stellar address.");
  }
  const rpcServer = server ?? new rpc.Server(config.rpcUrl);
  let source;
  try {
    source = await rpcServer.getAccount(request.sourcePublicKey);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TxBuildError("RPC_ERROR", `failed to load source account: ${detail}`, {
      cause: error,
    });
  }
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: config.networkPassphrase,
  })
    .addOperation(new Contract(contractId).call(request.functionName, ...request.args))
    .setTimeout(UNSIGNED_TX_TIMEOUT_SECS)
    .build();
  try {
    const prepared = await rpcServer.prepareTransaction(tx);
    return prepared.toXDR();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TxBuildError(
      "SIMULATION_FAILED",
      `simulation failed for ${request.functionName}: ${detail}`,
      { cause: error },
    );
  }
}
