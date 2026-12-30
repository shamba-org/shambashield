import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const opsRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Operations API");

  app.get("/ops/health", handler);
  app.get("/ops/exceptions", handler);
  app.get("/ops/reconciliation", handler);
};
