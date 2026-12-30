import { fileURLToPath } from "node:url";
import { createDb, type DbHandle } from "@shambashield/db";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadCursor, saveCursor } from "../src/chain/cursor.ts";

const DATABASE_URL =
  process.env["DATABASE_URL"] ?? "postgres://shambashield:shambashield@localhost:5432/shambashield";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

let handle: DbHandle;

beforeAll(async () => {
  handle = createDb(DATABASE_URL);
  await migrate(handle.db, { migrationsFolder: MIGRATIONS_FOLDER });
}, 30_000);

afterAll(async () => {
  await handle.close();
});

describe("chain cursor", () => {
  it("defaults fresh and roundtrips saves", async () => {
    const network = `testnet-cursor-${Date.now()}`;
    const contractId = `C${"A".repeat(55)}`;
    await expect(loadCursor(handle.db, network, contractId)).resolves.toStrictEqual({
      network,
      contractId,
      lastLedger: 0n,
      lastEventCursor: null,
    });
    await saveCursor(handle.db, {
      network,
      contractId,
      lastLedger: 100n,
      lastEventCursor: "100-1",
    });
    await expect(loadCursor(handle.db, network, contractId)).resolves.toMatchObject({
      lastLedger: 100n,
      lastEventCursor: "100-1",
    });
    await saveCursor(handle.db, { network, contractId, lastLedger: 200n, lastEventCursor: null });
    await expect(loadCursor(handle.db, network, contractId)).resolves.toMatchObject({
      lastLedger: 200n,
      lastEventCursor: null,
    });
  });
});
