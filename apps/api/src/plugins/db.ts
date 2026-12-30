import { NotImplementedError } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";

/** PostgreSQL pool decoration for route plugins. Not wired yet. */
export const dbPlugin: FastifyPluginAsync = async () => {
  throw new NotImplementedError("Database plugin");
};
