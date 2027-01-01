import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { ApiProblem, parseInput, requireDb } from "../lib/http.ts";
import type { ApiRouteOptions } from "../lib/route-options.ts";
import { requireUser } from "../plugins/auth.ts";
import { requireOpsAccess } from "../services/permissions.ts";
import {
  createDbLoginThrottle,
  issueInviteCode,
  loginAsDemoUser,
  loginWithCode,
} from "../services/session.ts";

const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(320),
  code: z.string().trim().min(1).max(64),
});

const inviteBodySchema = z.object({
  email: z.string().trim().toLowerCase().min(3).max(320),
});

export const authRoutes: FastifyPluginAsync<ApiRouteOptions> = async (app, options) => {
  app.post("/auth/login", async (request, reply) => {
    const db = requireDb(options.db);
    const secret = options.sessionSecret;
    if (!secret) {
      throw new ApiProblem(
        503,
        "AUTH_NOT_CONFIGURED",
        "Session signing is not configured for this API process.",
      );
    }
    const body = parseInput(loginBodySchema, request.body);
    const throttle = createDbLoginThrottle(db);
    const result = await loginWithCode(db, body.email, body.code, secret, throttle, request.ip);
    return reply.code(200).send(result);
  });

  app.get("/auth/demo", async () => {
    throw new ApiProblem(
      405,
      "METHOD_NOT_ALLOWED",
      "Demo login requires POST /api/auth/demo. Use the demo button at https://shambashield.vercel.app/sign-in.",
    );
  });

  app.post("/auth/demo", async (request, reply) => {
    const db = requireDb(options.db);
    const secret = options.sessionSecret;
    if (!secret) {
      throw new ApiProblem(
        503,
        "AUTH_NOT_CONFIGURED",
        "Session signing is not configured for this API process.",
      );
    }
    if (!options.demoLoginEmail) {
      throw new ApiProblem(404, "DEMO_LOGIN_DISABLED", "Demo login is not enabled.");
    }
    const throttle = createDbLoginThrottle(db, 30);
    const throttleKey = `demo:${request.ip}`;
    await throttle.check(throttleKey);
    await throttle.recordFailure(throttleKey);
    const result = await loginAsDemoUser(db, options.demoLoginEmail, secret);
    return reply.code(200).send(result);
  });

  app.get("/auth/me", { preHandler: app.authenticate }, async (request) => {
    const user = requireUser(request);
    return { user };
  });

  // Invite issue lives with ops so the allow-list gate stays in one place.
  app.post("/ops/invites", { preHandler: app.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    requireOpsAccess(user.email, options.opsAdminEmails);
    const body = parseInput(inviteBodySchema, request.body);
    const invite = await issueInviteCode(db, body.email, user.userId);
    return reply.code(201).send(invite);
  });
};
