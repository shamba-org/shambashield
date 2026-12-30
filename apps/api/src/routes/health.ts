import { healthResponseSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get("/health", async () =>
    healthResponseSchema.parse({
      status: "ok",
      service: "api",
      version: "0.1.0",
    }),
  );
};
