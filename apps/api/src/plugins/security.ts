import type { FastifyInstance } from "fastify";

/** Baseline response headers. The API never serves framed or sniffed content. */
export function registerSecurityHeaders(app: FastifyInstance): void {
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.removeHeader("X-Powered-By");
    return payload;
  });
}
