import { NotImplementedError } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";

/** Rate limits, body size limits, and security headers. Not wired yet. */
export const securityPlugin: FastifyPluginAsync = async () => {
  throw new NotImplementedError("Security plugin");
};
