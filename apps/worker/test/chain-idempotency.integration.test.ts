import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { chainTransactions, createDb, type Database, type DbHandle } from "@shambashield/db";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drizzleChainTxStore } from "../src/chain/idempotency.ts";

const DATABASE_URL =
  process.env["DATABASE_URL"] ?? "postgres://shambashield:shambashield@localhost:5432/shambashield";
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../packages/db/migrations", import.meta.url),
);

let handle: DbHandle;
let db: Database;
const keys: string[] = [];

beforeAll(async () => {
  handle = createDb(DATABASE_URL);
  db = handle.db;
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}, 30_000);

afterAll(async () => {
  for (const key of keys) {
    await db.delete(chainTransactions).where(eq(chainTransactions.idempotencyKey, key));
  }
  await handle.close();
});

describe("drizzle chain transaction store", () => {
  it("reserves once, blocks active keys, and reacquires failed keys", async () => {
    const store = drizzleChainTxStore(db);
    const key = `test:${randomUUID()}`;
    keys.push(key);

    const first = await store.reserve({ kind: "claim", idempotencyKey: key });
    expect(first.acquired).toBe(true);
    expect(first.row).toMatchObject({ status: "pending", txHash: null });

    const pending = await store.reserve({ kind: "claim", idempotencyKey: key });
    expect(pending).toMatchObject({
      acquired: false,
      row: { status: "pending" },
    });

    await store.markSubmitted(first.row.id, "a".repeat(64));
    const submitted = await store.reserve({ kind: "claim", idempotencyKey: key });
    expect(submitted).toMatchObject({
      acquired: false,
      row: { status: "submitted", txHash: "a".repeat(64) },
    });

    await store.markFailed(first.row.id, "rpc rejected");
    const retry = await store.reserve({ kind: "claim", idempotencyKey: key });
    expect(retry.acquired).toBe(true);
    expect(retry.row).toMatchObject({ status: "pending", txHash: null });
    expect(retry.row.id).toBe(first.row.id);

    await store.markConfirmed(first.row.id, "b".repeat(64));
    const confirmed = await store.reserve({ kind: "claim", idempotencyKey: key });
    expect(confirmed).toMatchObject({
      acquired: false,
      row: { status: "confirmed", txHash: "b".repeat(64) },
    });
  });
});
