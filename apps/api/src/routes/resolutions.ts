import {
  hex32Schema,
  stellarAccountAddressSchema,
  uuidSchema,
} from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { parseInput, requireDb, requireStellar } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { confirmResolve, prepareResolve } from "../services/disputes.ts";

const prepareBodySchema = z.object({
  sourcePublicKey: stellarAccountAddressSchema,
  triggered: z.boolean(),
  evidenceHash: hex32Schema,
});

const confirmBodySchema = z.object({ signedXdr: z.string().min(1) });

export const resolutionRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.post(
    "/batches/:id/resolve/prepare",
    { preHandler: app.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
      const body = parseInput(prepareBodySchema, request.body);
      return prepareResolve(
        db,
        id,
        body.sourcePublicKey,
        body.triggered,
        body.evidenceHash,
        user.userId,
        user.email,
        stellar,
        options.opsAdminEmails,
        options.chainServers?.txServer,
      );
    },
  );

  app.post(
    "/batches/:id/resolve/confirm",
    { preHandler: app.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
      const body = parseInput(confirmBodySchema, request.body);
      return confirmResolve(
        db,
        id,
        body.signedXdr,
        user.userId,
        user.email,
        stellar,
        options.opsAdminEmails,
        options.chainServers?.submitServer,
      );
    },
  );
};
