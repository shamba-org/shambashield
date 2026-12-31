import { uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { notImplementedHandler, parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { getOrganization, listOrganizations } from "../services/orgs.ts";
import {
  requireOpsAccess,
  requireOrgMember,
  requireOrgRole,
} from "../services/permissions.ts";

export const orgRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/orgs", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    return { organizations: await listOrganizations(db, user.userId) };
  });

  app.get("/orgs/:id", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    await requireOrgMember(db, user.userId, id);
    return { organization: await getOrganization(db, id) };
  });

  app.post("/orgs", { preHandler: app.authenticate }, async (request, reply) => {
    const user = requireUser(request);
    requireOpsAccess(user.email, options.opsAdminEmails);
    return notImplementedHandler("Organizations API")(request, reply);
  });

  app.patch("/orgs/:id", { preHandler: app.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    await requireOrgRole(db, user.userId, id, "org_admin");
    return notImplementedHandler("Organizations API")(request, reply);
  });
};
