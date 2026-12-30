import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const farmerRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Farmers API");

  app.get("/farmers", handler);
  app.post("/farmers", handler);
  app.post("/farmers/import", handler);
  app.get("/farmers/:id", handler);
  app.patch("/farmers/:id", handler);
};
