import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";

export const resolutionRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app) => {
  const handler = notImplementedHandler("Resolutions API");

  app.post("/batches/:id/resolve/prepare", { preHandler: app.authenticate }, handler);
  app.post("/batches/:id/resolve/confirm", { preHandler: app.authenticate }, handler);
};
