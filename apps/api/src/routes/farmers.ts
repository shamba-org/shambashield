import { farmerInputSchema, uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { CsvImportError } from "../lib/csv.ts";
import { ApiProblem, notImplementedHandler, parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { createFarmer, importFarmers, listFarmers } from "../services/farmers.ts";
import { requireOrgMember, requireOrgRole } from "../services/permissions.ts";

const importBodySchema = z.object({
  orgId: uuidSchema,
  csv: z.string().min(1),
});

export const farmerRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/farmers", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { orgId } = parseInput(z.object({ orgId: uuidSchema }), request.query);
    const role = await requireOrgMember(db, user.userId, orgId);
    return { farmers: await listFarmers(db, orgId, user.userId, role !== "org_admin") };
  });

  app.post("/farmers/import", { preHandler: app.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const input = parseInput(importBodySchema, request.body);
    await requireOrgRole(db, user.userId, input.orgId, "org_admin");
    try {
      const result = await importFarmers(db, input.orgId, input.csv, user.userId);
      return reply.code(201).send(result);
    } catch (error) {
      if (error instanceof CsvImportError) {
        throw new ApiProblem(400, "INVALID_CSV", error.message, error.errors);
      }
      throw error;
    }
  });

  app.post("/farmers", { preHandler: app.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const input = parseInput(
      farmerInputSchema.extend({ orgId: uuidSchema }),
      request.body,
    );
    await requireOrgRole(db, user.userId, input.orgId, "org_admin");
    const { orgId, ...farmerInput } = input;
    const result = await createFarmer(db, orgId, farmerInput, user.userId);
    return reply.code(201).send(result);
  });

  const handler = notImplementedHandler("Farmers API");
  app.get("/farmers/:id", { preHandler: app.authenticate }, handler);
  app.patch("/farmers/:id", { preHandler: app.authenticate }, handler);
};
