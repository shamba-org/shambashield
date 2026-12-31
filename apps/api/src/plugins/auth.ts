import type { FastifyInstance, FastifyRequest } from "fastify";
import { ApiProblem } from "../lib/http.ts";

export interface SessionUser {
  userId: string;
  email: string;
}

/**
 * Session verification. Production verifies the API's own JWTs;
 * without a verifier the API ships fail-closed with no sessions.
 */
export interface SessionVerifier {
  verify(token: string): Promise<SessionUser | null>;
}

export interface AuthOptions {
  verifier?: SessionVerifier;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: SessionUser;
  }
  interface FastifyInstance {
    authenticate: (request: FastifyRequest) => Promise<void>;
  }
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  return token === "" ? null : token;
}

/**
 * Register session auth on the root instance so every route plugin
 * inherits the authenticate hook. No verifier means every protected
 * route fails closed with 401.
 */
export function registerAuth(app: FastifyInstance, options: AuthOptions): void {
  app.decorate("authenticate", async (request: FastifyRequest) => {
    const token = bearerToken(request);
    let session: SessionUser | null = null;
    if (token && options.verifier) {
      try {
        session = await options.verifier.verify(token);
      } catch {
        session = null;
      }
    }
    if (!session) {
      throw new ApiProblem(401, "UNAUTHORIZED", "A valid session token is required.");
    }
    request.user = session;
  });
}

/** Read the authenticated user after the authenticate hook. Never returns undefined. */
export function requireUser(request: FastifyRequest): SessionUser {
  if (!request.user) {
    throw new ApiProblem(401, "UNAUTHORIZED", "A valid session token is required.");
  }
  return request.user;
}
