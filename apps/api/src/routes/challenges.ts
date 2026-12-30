import type { FastifyPluginAsync } from "fastify";
import { notImplementedHandler } from "../lib/http.ts";

export const challengeRoutes: FastifyPluginAsync = async (app) => {
  const handler = notImplementedHandler("Challenges API");

  app.post("/batches/:id/challenge/prepare", handler);
  app.post("/batches/:id/challenge/confirm", handler);
};
