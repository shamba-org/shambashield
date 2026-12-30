import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const batchRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Batches API");

  app.get("/batches", handler);
  app.post("/batches", handler);
  app.get("/batches/:id", handler);
  app.post("/batches/:id/prepare", handler);
  app.post("/batches/:id/confirm", handler);
};
