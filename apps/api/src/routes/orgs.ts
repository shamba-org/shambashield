import { uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { notImplementedHandler, parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { getOrganization, listOrganizations } from "../services/orgs.ts";

export const orgRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/orgs", async () => {
    const db = requireDb(options.db);
    return { organizations: await listOrganizations(db) };
  });

  app.get("/orgs/:id", async (request) => {
    const db = requireDb(options.db);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return { organization: await getOrganization(db, id) };
  });

  const handler = notImplementedHandler("Organizations API");
  app.post("/orgs", handler);
  app.patch("/orgs/:id", handler);
};
