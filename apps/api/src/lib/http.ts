import type { Database } from "@shambashield/db";
import type { StellarConfig } from "@shambashield/stellar";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ZodType } from "zod";

export class ApiProblem extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiProblem";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/** Stable error response used by scaffold resource routes. */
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

export function requireDb(db: Database | undefined): Database {
  if (db === undefined) {
    throw new ApiProblem(
      503,
      "DATABASE_UNAVAILABLE",
      "The database is not configured for this API process.",
    );
  }
  return db;
}

export function requireStellar(config: StellarConfig | undefined): StellarConfig {
  if (config === undefined || !config.coverPoolContractId) {
    throw new ApiProblem(
      503,
      "CHAIN_NOT_CONFIGURED",
      "The CoverPool contract is not deployed on this network yet.",
    );
  }
  return config;
}

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => {
        const path = issue.path.join(".") || "request";
        return `${path}: ${issue.message}`;
      })
      .join("; ");
    throw new ApiProblem(400, "VALIDATION_ERROR", message, parsed.error.issues);
  }
  return parsed.data;
}
