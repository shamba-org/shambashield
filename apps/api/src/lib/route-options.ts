import type { Database } from "@shambashield/db";
import type { StellarConfig, StellarNetwork } from "@shambashield/stellar";

export interface ApiRouteOptions {
  db?: Database;
  network: StellarNetwork;
  stellar?: StellarConfig;
  opsAdminEmails: readonly string[];
}
