import type { Database } from "@shambashield/db";
import type {
  CoverPoolClient,
  StellarConfig,
  StellarNetwork,
  TxServer,
} from "@shambashield/stellar";
import type { rpc } from "@stellar/stellar-sdk";

export interface ApiRouteOptions {
  db?: Database;
  network: StellarNetwork;
  stellar?: StellarConfig;
  sessionSecret?: string;
  /**
   * Test seam for chain calls. Production leaves this undefined and
   * the routes build live RPC servers from the Stellar config.
   */
  chainServers?: {
    txServer?: TxServer;
    submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
    poolClient?: Pick<CoverPoolClient, "getPoolState">;
  };
  opsAdminEmails: readonly string[];
  /** Public demo account. Undefined disables POST /api/auth/demo. */
  demoLoginEmail?: string;
}
