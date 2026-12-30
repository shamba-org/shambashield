import { NotImplementedError } from "@shambashield/shared";
import type { FastifyPluginAsync } from "fastify";

/** Auth.js session verification and org scope checks. Not wired yet. */
export const authPlugin: FastifyPluginAsync = async () => {
  throw new NotImplementedError("Auth plugin");
};
