import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { requireOpsAccess } from "../services/permissions.ts";

export const opsRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  const stub = notImplementedHandler("Operations API");
  const handler: typeof stub = async (request, reply) => {
    requireOpsAccess(requireUser(request).email, options.opsAdminEmails);
    return stub(request, reply);
  };

  app.get("/ops/health", { preHandler: app.authenticate }, handler);
  app.get("/ops/exceptions", { preHandler: app.authenticate }, handler);
  app.get("/ops/reconciliation", { preHandler: app.authenticate }, handler);
};
