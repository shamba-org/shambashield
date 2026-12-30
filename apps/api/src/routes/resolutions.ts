import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const resolutionRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Resolutions API");

  app.post("/batches/:id/resolve/prepare", handler);
  app.post("/batches/:id/resolve/confirm", handler);
};
