import { batchInputSchema, uuidSchema } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import {
  confirmBatch,
  createDraftBatch,
  getBatch,
  listBatches,
  prepareBatch,
} from "../services/batches.ts";

export const batchRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.get("/batches", async (request) => {
    const db = requireDb(options.db);
    const { orgId } = parseInput(z.object({ orgId: uuidSchema }), request.query);
    return listBatches(db, orgId, options.network);
  });

  app.post("/batches", async (request, reply) => {
    const db = requireDb(options.db);
    const input = parseInput(batchInputSchema, request.body);
    const result = await createDraftBatch(db, input, options.network);
    return reply.code(201).send(result);
  });

  app.get("/batches/:id", async (request) => {
    const db = requireDb(options.db);
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return getBatch(db, id, options.network);
  });

  app.post("/batches/:id/prepare", async (request) => {
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    return prepareBatch(id);
  });
  app.post("/batches/:id/confirm", async (request) => {
    const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
    const body = parseInput(z.object({ signedXdr: z.string().min(1) }), request.body);
    return confirmBatch(id, body.signedXdr);
  });
};
