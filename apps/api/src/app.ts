import Fastify, { type FastifyInstance } from "fastify";
import { registerErrorHandlers } from "./plugins/errors.ts";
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
}

export function buildApp(options: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? true });
  registerErrorHandlers(app);

  app.register(healthRoutes);
  app.register(orgRoutes, { prefix: "/api" });
  app.register(farmerRoutes, { prefix: "/api" });
  app.register(batchRoutes, { prefix: "/api" });
  app.register(challengeRoutes, { prefix: "/api" });
  app.register(resolutionRoutes, { prefix: "/api" });
  app.register(payoutRoutes, { prefix: "/api" });
  app.register(opsRoutes, { prefix: "/api" });
  app.register(publicRoutes, { prefix: "/api" });

  return app;
}
