import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const orgRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Organizations API");

  app.get("/orgs", handler);
  app.post("/orgs", handler);
  app.get("/orgs/:id", handler);
  app.patch("/orgs/:id", handler);
};
