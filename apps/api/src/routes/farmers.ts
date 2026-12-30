import { uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { CsvImportError } from "../lib/csv.ts";
import { ApiProblem, notImplementedHandler, parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { importFarmers, listFarmers } from "../services/farmers.ts";

const importBodySchema = z.object({
  orgId: uuidSchema,
  csv: z.string().min(1),
});

export const farmerRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/farmers", async (request) => {
    const db = requireDb(options.db);
    const { orgId } = parseInput(z.object({ orgId: uuidSchema }), request.query);
    return { farmers: await listFarmers(db, orgId) };
  });

  app.post("/farmers/import", async (request, reply) => {
    const db = requireDb(options.db);
    const input = parseInput(importBodySchema, request.body);
    try {
      const result = await importFarmers(db, input.orgId, input.csv);
      return reply.code(201).send(result);
    } catch (error) {
      if (error instanceof CsvImportError) {
        throw new ApiProblem(400, "INVALID_CSV", error.message, error.errors);
      }
      throw error;
    }
  });

  const handler = notImplementedHandler("Farmers API");
  app.post("/farmers", handler);
  app.get("/farmers/:id", handler);
  app.patch("/farmers/:id", handler);
};
