#!/usr/bin/env tsx
/**
 * Local test oracle signer. Testnet/dev only: it holds a raw Ed25519
 * seed in process memory and refuses to start anywhere near mainnet.
 *
 * Production signers are independent HTTP services holding their own
 * keys. This stub exists so a local stack can exercise the real
 * collect-two-of-three flow. Run three instances with distinct
 * seeds and ports, then point ORACLE_SIGNER_*_URL at them.
 *
 * Required environment:
 *   ORACLE_LOCAL_SEED   64 hex chars (Ed25519 seed).
 * Optional:
 *   PORT                Listen port (default 4101).
 *   STELLAR_NETWORK     Must not be "mainnet".
 */
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const HEX64 = /^[0-9a-fA-F]{64}$/;
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

function fail(message: string): never {
  console.error(`oracle-signer-local: ${message}`);
  process.exit(1);
}

if ((process.env["STELLAR_NETWORK"] ?? "").toLowerCase() === "mainnet") {
  fail("refusing to run against mainnet.");
}
const seedHex = (process.env["ORACLE_LOCAL_SEED"] ?? "").trim();
if (!HEX64.test(seedHex)) {
  fail("ORACLE_LOCAL_SEED must be 64 hex characters.");
}
const port = Number(process.env["PORT"] ?? "4101");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  fail(`PORT must be a valid port (got: ${process.env["PORT"]}).`);
}

const privateKey = createPrivateKey({
  key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seedHex, "hex")]),
  format: "der",
  type: "pkcs8",
});
const spki = createPublicKey(privateKey).export({ format: "der", type: "spki" });
const signer = Buffer.from(spki.subarray(-32)).toString("hex").toLowerCase();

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
    if (request.method === "GET" && request.url === "/health") {
      send(response, 200, { signer });
      return;
    }
    if (request.method === "POST" && request.url === "/sign") {
      const data = JSON.parse(await readBody(request)) as { payloadHash?: unknown };
      if (typeof data?.payloadHash !== "string" || !HEX64.test(data.payloadHash)) {
        send(response, 400, { error: "payloadHash must be 64 hex characters." });
        return;
      }
      const signature = sign(null, Buffer.from(data.payloadHash, "hex"), privateKey);
      send(response, 200, { signer, signature: signature.toString("hex") });
      return;
    }
    send(response, 404, { error: "not found." });
  } catch {
    send(response, 400, { error: "invalid JSON body." });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`oracle-signer-local: signer ${signer} on http://127.0.0.1:${port}`);
});
