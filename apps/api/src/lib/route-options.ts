import type { Database } from "@shambashield/db";
import type { StellarNetwork } from "@shambashield/stellar";

export interface ApiRouteOptions {
  db?: Database;
  network: StellarNetwork;
  opsAdminEmails: readonly string[];
}
