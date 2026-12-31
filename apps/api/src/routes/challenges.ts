import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";

export const challengeRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app) => {
  const handler = notImplementedHandler("Challenges API");

  app.post("/batches/:id/challenge/prepare", { preHandler: app.authenticate }, handler);
  app.post("/batches/:id/challenge/confirm", { preHandler: app.authenticate }, handler);
};
