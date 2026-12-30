import type { FastifyReply, FastifyRequest } from "fastify";

/** Stable error response used by all scaffold resource routes. */
export function sendNotImplemented(reply: FastifyReply, area: string) {
  return reply.code(501).send({
    error: {
      code: "NOT_IMPLEMENTED",
      message: `${area} is not implemented yet.`,
      requestId: reply.request.id,
    },
  });
}

/** Create a placeholder route handler for a resource area. */
export function notImplementedHandler(area: string) {
  return async (_request: FastifyRequest, reply: FastifyReply) =>
    sendNotImplemented(reply, area);
}
