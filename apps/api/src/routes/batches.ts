import { batchInputSchema, stellarAccountAddressSchema, uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseInput, requireDb, requireStellar } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import {
  confirmBatch,
  createDraftBatch,
  discardDraftBatch,
  getBatch,
  listBatches,
  prepareBatch,
} from "../services/batches.ts";
import { requireOrgMember, requireOrgRole } from "../services/permissions.ts";

export const batchRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/batches", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { orgId } = parseInput(z.object({ orgId: uuidSchema }), request.query);
    await requireOrgMember(db, user.userId, orgId);
    return listBatches(db, orgId, options.network);
  });

  app.post("/batches", { preHandler: app.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const input = parseInput(batchInputSchema, request.body);
    await requireOrgRole(db, user.userId, input.orgId, "org_admin");
    const result = await createDraftBatch(db, input, options.network, user.userId);
    return reply.code(201).send(result);
  });

  app.get("/batches/:id", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return getBatch(db, id, options.network, user.userId);
  });

  app.delete("/batches/:id", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return discardDraftBatch(db, id, options.network, user.userId);
  });

  app.post("/batches/:id/prepare", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const stellar = requireStellar(options.stellar);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    const body = parseInput(
      z.object({ sourcePublicKey: stellarAccountAddressSchema }),
      request.body,
    );
    return prepareBatch(db, id, body.sourcePublicKey, user.userId, stellar, options.chainServers?.txServer);
  });
  app.post("/batches/:id/confirm", { preHandler: app.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const stellar = requireStellar(options.stellar);
    const user = requireUser(request);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    const body = parseInput(z.object({ signedXdr: z.string().min(1) }), request.body);
    return confirmBatch(db, id, body.signedXdr, user.userId, stellar, options.chainServers?.submitServer);
  });
};
