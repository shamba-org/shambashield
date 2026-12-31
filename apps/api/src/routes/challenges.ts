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
import { confirmChallenge, prepareChallenge } from "../services/disputes.ts";

const prepareBodySchema = z.object({
  sourcePublicKey: stellarAccountAddressSchema,
  reasonHash: hex32Schema,
});

const confirmBodySchema = z.object({ signedXdr: z.string().min(1) });

export const challengeRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.post(
    "/batches/:id/challenge/prepare",
    { preHandler: app.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
      const body = parseInput(prepareBodySchema, request.body);
      return prepareChallenge(
        db,
        id,
        body.sourcePublicKey,
        body.reasonHash,
        user.userId,
        stellar,
        options.chainServers?.txServer,
      );
    },
  );

  app.post(
    "/batches/:id/challenge/confirm",
    { preHandler: app.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z.object({ id: uuidSchema }), request.params);
      const body = parseInput(confirmBodySchema, request.body);
      return confirmChallenge(
        db,
        id,
        body.signedXdr,
        user.userId,
        stellar,
        options.chainServers?.submitServer,
      );
    },
  );
};
