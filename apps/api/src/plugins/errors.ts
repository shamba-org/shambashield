import type { FastifyInstance } from "fastify";

function errorStatusCode(error: unknown): number {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const statusCode = (error as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === "number" && statusCode >= 400 && statusCode < 600) {
      return statusCode;
    }
  }
  return 500;
}

function errorCode(error: unknown, status: number): string {
  if (status === 500) {
    return "INTERNAL_ERROR";
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && code.length > 0) {
      return code;
    }
  }
  return "REQUEST_ERROR";
}

function errorDetails(error: unknown, status: number): unknown {
  if (status >= 500 || typeof error !== "object" || error === null || !("details" in error)) {
    return undefined;
  }
  return (error as { details?: unknown }).details;
}

/** Stable JSON error shape: code, plain message, request ID, optional details. */
export function registerErrorHandlers(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    const status = errorStatusCode(error);
    request.log.error({ err: error }, status >= 500 ? "unexpected server error" : "request failed");
    const details = errorDetails(error, status);
    reply.code(status).send({
      error: {
        code: errorCode(error, status),
        message:
          status === 500
            ? "Unexpected server error."
            : error instanceof Error
              ? error.message
              : "Request failed.",
        requestId: request.id,
        ...(details === undefined ? {} : { details }),
      },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "Route not found.",
        requestId: request.id,
      },
    });
  });
}
