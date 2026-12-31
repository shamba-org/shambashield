import { CoverPoolClient } from "@shambashield/stellar";
import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { z } from "zod";
import { parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { requireOpsAccess } from "../services/permissions.ts";
import { getOpsExceptions, getOpsHealth, getOpsReconciliation } from "../services/ops.ts";

const limitQuery = z.object({ limit: z.coerce.number().int().default(25) });

export const opsRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  const opsOnly = async (request: FastifyRequest): Promise<void> => {
    requireOpsAccess(requireUser(request).email, options.opsAdminEmails);
  };

  app.get(
    "/ops/health",
    { preHandler: [app.authenticate, opsOnly] },
    async () => {
      const db = requireDb(options.db);
      const poolClient =
        options.chainServers?.poolClient ??
        (options.stellar?.coverPoolContractId ? new CoverPoolClient(options.stellar) : null);
      return getOpsHealth(db, options.network, poolClient);
    },
  );

  app.get(
    "/ops/exceptions",
    { preHandler: [app.authenticate, opsOnly] },
    async (request) => {
      const db = requireDb(options.db);
      const { limit } = parseInput(limitQuery, request.query);
      return getOpsExceptions(db, limit);
    },
  );

  app.get(
    "/ops/reconciliation",
    { preHandler: [app.authenticate, opsOnly] },
    async (request) => {
      const db = requireDb(options.db);
      const { limit } = parseInput(limitQuery, request.query);
      return getOpsReconciliation(db, limit);
    },
  );
};
