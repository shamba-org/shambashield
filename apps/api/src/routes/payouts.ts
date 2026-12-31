import { uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { notImplementedHandler, parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { getBatchPayouts } from "../services/batches.ts";

export const payoutRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/batches/:id/payouts", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return getBatchPayouts(db, id, options.network, user.userId);
  });

  const handler = notImplementedHandler("Payouts API");
  app.get("/claims/:id", { preHandler: app.authenticate }, handler);
  app.post("/claims/:id/retry", { preHandler: app.authenticate }, handler);
};
