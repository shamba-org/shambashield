import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const publicRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Public API");

  app.get("/public/summary", handler);
  app.get("/public/batches", handler);
};
