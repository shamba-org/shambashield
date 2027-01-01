import type { Database } from "@shambashield/db";
import type {
  CoverPoolClient,
  StellarConfig,
  StellarNetwork,
  TxServer,
} from "@shambashield/stellar";
import type { rpc } from "@stellar/stellar-sdk";
import Fastify, { type FastifyInstance } from "fastify";
import { registerAuth, type SessionVerifier } from "./plugins/auth.ts";
import { registerErrorHandlers } from "./plugins/errors.ts";
import { registerSecurityHeaders } from "./plugins/security.ts";
import { authRoutes } from "./routes/auth.ts";
import { batchRoutes } from "./routes/batches.ts";
import { challengeRoutes } from "./routes/challenges.ts";
import { farmerRoutes } from "./routes/farmers.ts";
import { healthRoutes } from "./routes/health.ts";
import { opsRoutes } from "./routes/ops.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { payoutRoutes } from "./routes/payouts.ts";
import { publicRoutes } from "./routes/public.ts";
import { resolutionRoutes } from "./routes/resolutions.ts";

export interface BuildAppOptions {
  logger?: boolean;
  db?: Database;
  network?: StellarNetwork;
  stellar?: StellarConfig;
  sessionSecret?: string;
  chainServers?: {
    txServer?: TxServer;
    submitServer?: Pick<rpc.Server, "sendTransaction" | "getTransaction">;
    poolClient?: Pick<CoverPoolClient, "getPoolState">;
  };
  verifier?: SessionVerifier;
  opsAdminEmails?: readonly string[];
  demoLoginEmail?: string;
}

const LOCAL_ORIGIN_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const network = options.network ?? "testnet";
  if (network === "mainnet") {
    throw new Error("This local slice supports Stellar Testnet only.");
  }
  const app = Fastify({ logger: options.logger ?? true, ignoreTrailingSlash: true });
  registerErrorHandlers(app);
  registerSecurityHeaders(app);
  registerAuth(app, { verifier: options.verifier });

  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (typeof origin === "string" && LOCAL_ORIGIN_PATTERN.test(origin)) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Vary", "Origin");
      reply.header("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
      reply.header("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
    }
  });
  app.options("/*", async (_request, reply) => reply.code(204).send());

  const demoLoginEmail = options.demoLoginEmail?.trim().toLowerCase() || undefined;
  const routeOptions = {
    db: options.db,
    network,
    stellar: options.stellar,
    sessionSecret: options.sessionSecret,
    chainServers: options.chainServers,
    opsAdminEmails: (options.opsAdminEmails ?? []).filter(
      (email) => email.trim().toLowerCase() !== demoLoginEmail,
    ),
    demoLoginEmail,
  };
  app.register(healthRoutes);
  app.register(authRoutes, { prefix: "/api", ...routeOptions });
  app.register(orgRoutes, { prefix: "/api", ...routeOptions });
  app.register(farmerRoutes, { prefix: "/api", ...routeOptions });
  app.register(batchRoutes, { prefix: "/api", ...routeOptions });
  app.register(challengeRoutes, { prefix: "/api", ...routeOptions });
  app.register(resolutionRoutes, { prefix: "/api", ...routeOptions });
  app.register(payoutRoutes, { prefix: "/api", ...routeOptions });
  app.register(opsRoutes, { prefix: "/api", ...routeOptions });
  app.register(publicRoutes, { prefix: "/api", ...routeOptions });

  return app;
}
