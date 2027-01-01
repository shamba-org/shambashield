#!/usr/bin/env tsx
/**
 * Fake anchor partner for Phase 0. Testnet/dev only: it pretends to
 * pay mobile-money cash-outs and marks every cash-out paid on the
 * second status check. Production uses a real partner over HTTPS.
 *
 * Implements the partner contract the worker expects:
 *   POST /cashouts        -> { externalId, status }
 *   GET  /cashouts/:id    -> { externalId, status }
 *
 * Required environment:
 *   ANCHOR_FAKE_API_KEY   Bearer token the worker must present.
 * Optional:
 *   PORT                  Listen port (default 4110).
 *   STELLAR_NETWORK       Must not be "mainnet".
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

function fail(message: string): never {
  console.error(`anchor-fake: ${message}`);
  process.exit(1);
}

if ((process.env["STELLAR_NETWORK"] ?? "").toLowerCase() === "mainnet") {
  fail("refusing to run against mainnet.");
}
const apiKey = (process.env["ANCHOR_FAKE_API_KEY"] ?? "").trim();
if (!apiKey) {
  fail("ANCHOR_FAKE_API_KEY is not set.");
}
const port = Number(process.env["PORT"] ?? "4110");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  fail(`PORT must be a valid port (got: ${process.env["PORT"]}).`);
}

const ledger = new Map<string, { status: string; checks: number }>();
let counter = 0;

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(`${JSON.stringify(body)}\n`);
}

const server = createServer(async (request, response) => {
  try {
    if (request.headers["authorization"] !== `Bearer ${apiKey}`) {
      send(response, 401, { error: "unauthorized." });
      return;
    }
    if (request.method === "POST" && request.url === "/cashouts") {
      const data = JSON.parse(await readBody(request)) as { claimId?: unknown };
      if (typeof data?.claimId !== "string" || data.claimId === "") {
        send(response, 400, { error: "claimId is required." });
        return;
      }
      counter += 1;
      const externalId = `fake-anchor-${counter}`;
      ledger.set(externalId, { status: "pending", checks: 0 });
      send(response, 200, { externalId, status: "pending" });
      return;
    }
    const match = request.method === "GET" ? request.url?.match(/^\/cashouts\/([^/]+)$/) : null;
    if (match?.[1]) {
      const externalId = decodeURIComponent(match[1]);
      const entry = ledger.get(externalId);
      if (!entry) {
        send(response, 404, { error: "unknown cash-out." });
        return;
      }
      entry.checks += 1;
      if (entry.checks >= 2) {
        entry.status = "paid";
      }
      send(response, 200, { externalId, status: entry.status });
      return;
    }
    send(response, 404, { error: "not found." });
  } catch {
    send(response, 400, { error: "invalid JSON body." });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`anchor-fake: listening on http://127.0.0.1:${port}`);
});
