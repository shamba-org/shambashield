import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const payoutRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Payouts API");

  app.get("/batches/:id/payouts", handler);
  app.get("/claims/:id", handler);
  app.post("/claims/:id/retry", handler);
};
