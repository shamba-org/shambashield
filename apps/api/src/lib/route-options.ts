import type { Database } from "@shambashield/db";
import type { StellarConfig, StellarNetwork, TxServer } from "@shambashield/stellar";
import type { rpc } from "@stellar/stellar-sdk";

export interface ApiRouteOptions {
  db?: Database;
  network: StellarNetwork;
  stellar?: StellarConfig;
  /**
   * Test seam for chain calls. Production leaves this undefined and
   * the routes build live RPC servers from the Stellar config.
   */
  chainServers?: {
    txServer?: TxServer;
    submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
  };
  opsAdminEmails: readonly string[];
}
