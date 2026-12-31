import { uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { getPublicBatch, getPublicBatches, getPublicSummary } from "../services/public.ts";

const limitQuery = z.object({ limit: z.coerce.number().int().default(25) });

/** Open transparency routes. No auth, no PII in any response. */
export const publicRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/public/summary", async () => {
    const db = requireDb(options.db);
    return { ...(await getPublicSummary(db)), network: options.network };
  });

  app.get("/public/batches", async (request) => {
    const db = requireDb(options.db);
    const { limit } = parseInput(limitQuery, request.query);
    return { batches: await getPublicBatches(db, limit), network: options.network };
  });

  app.get("/public/batches/:id", async (request) => {
    const db = requireDb(options.db);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return { batch: await getPublicBatch(db, id), network: options.network };
  });
};
