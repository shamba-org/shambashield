/**
 * E2E: cooperative onboarding to an active on-chain batch.
 * Invite login, farmer import, draft batch, wallet prepare/confirm
 * through the API, then chain sync linking the on-chain batch ID.
 * Local stack only: Postgres plus stubbed RPC servers. Fake PII only.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { nativeToScVal } from "@stellar/stellar-sdk";
import { auditLog } from "@shambashield/db";
import { gridRefFor, orgRefFor } from "@shambashield/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildE2eApp,
  createE2eDatabase,
  e2eMapValue,
  e2eSignedXdr,
  e2eSyncEvents,
  e2eTopic,
  type E2eApp,
  type E2eDatabase,
} from "./harness.ts";

const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const GRID_CELL = "chirps-0.05:1830:4344";

let setup: E2eDatabase;
let api: E2eApp;
let sessionToken = "";
let batchId = "";
let batchSnapshot = {
  merkleRoot: "",
  liability: 0n,
  evaluationTs: 0,
  thresholdMmX100: 0,
};

beforeAll(async () => {
  setup = await createE2eDatabase("coop");
  api = await buildE2eApp(setup.db, setup);
}, 30_000);

afterAll(async () => {
  await api.app.close();
  await setup.close();
});

describe("cooperative flow", () => {
  it("logs in with an ops-issued invite code", async () => {
    const invite = await api.app.inject({
      method: "POST",
      url: "/api/ops/invites",
      headers: api.opsAuth,
      payload: { email: "demo-agent@shambashield.test" },
    });
    expect(invite.statusCode).toBe(201);
    const { code } = invite.json() as { code: string };

    const login = await api.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "demo-agent@shambashield.test", code },
    });
    expect(login.statusCode).toBe(200);
    const body = login.json() as { token: string; user: { userId: string } };
    expect(body.user.userId).toBe(setup.userId);
    sessionToken = body.token;

    const me = await api.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${sessionToken}` },
    });
    expect(me.statusCode).toBe(200);
  });

  function sessionAuth(): { authorization: string } {
    return { authorization: `Bearer ${sessionToken}` };
  }

  it("imports farmers and creates a draft batch", async () => {
    const csv = readFileSync(join(FIXTURES_DIR, "farmers.csv"), "utf8");
    const imported = await api.app.inject({
      method: "POST",
      url: "/api/farmers/import",
      headers: sessionAuth(),
      payload: { orgId: setup.orgId, csv },
    });
    expect(imported.statusCode).toBe(201);
    expect((imported.json() as { importedCount: number }).importedCount).toBe(5);

    const created = await api.app.inject({
      method: "POST",
      url: "/api/batches",
      headers: sessionAuth(),
      payload: {
        orgId: setup.orgId,
        seasonName: "E2E Long Rains",
        gridCellId: GRID_CELL,
        timezone: "Africa/Nairobi",
        seasonStart: "2027-03-01T00:00:00Z",
        seasonEnd: "2027-05-31T23:59:59Z",
        evaluationAt: "2027-06-15T23:59:59Z",
        thresholdMmX100: 8000,
        payoutAmountStroops: "100000000",
        premiumStroops: "0",
      },
    });
    expect(created.statusCode).toBe(201);
    const body = created.json() as {
      batch: {
        id: string;
        status: string;
        enrollmentCount: number;
        merkleRoot: string | null;
        totalLiabilityStroops: string;
        evaluationAt: string;
        thresholdMmX100: number;
      };
    };
    expect(body.batch.status).toBe("draft");
    expect(body.batch.enrollmentCount).toBe(5);
    batchId = body.batch.id;
    batchSnapshot = {
      merkleRoot: body.batch.merkleRoot ?? "",
      liability: BigInt(body.batch.totalLiabilityStroops),
      evaluationTs: Math.floor(new Date(body.batch.evaluationAt).getTime() / 1000),
      thresholdMmX100: body.batch.thresholdMmX100,
    };
    expect(batchSnapshot.merkleRoot).toMatch(/^[0-9a-f]{64}$/);
  });

  it("prepares and confirms the on-chain registration", async () => {
    const orgs = await api.app.inject({
      method: "GET",
      url: `/api/orgs/${setup.orgId}`,
      headers: sessionAuth(),
    });
    expect(orgs.statusCode).toBe(200);
    const settlement = (orgs.json() as { organization: { settlementAddress: string } })
      .organization.settlementAddress;

    const prepare = await api.app.inject({
      method: "POST",
      url: `/api/batches/${batchId}/prepare`,
      headers: sessionAuth(),
      payload: { sourcePublicKey: settlement },
    });
    expect(prepare.statusCode).toBe(200);
    expect(
      (prepare.json() as { functionName: string }).functionName,
    ).toBe("create_batch");

    const confirm = await api.app.inject({
      method: "POST",
      url: `/api/batches/${batchId}/confirm`,
      headers: sessionAuth(),
      payload: { signedXdr: e2eSignedXdr() },
    });
    expect(confirm.statusCode).toBe(200);
    const confirmed = confirm.json() as { status: string; txHash: string };
    expect(confirmed.status).toBe("pending_chain");
    expect(confirmed.txHash).toMatch(/^[0-9a-f]{64}$/i);
  });

  it("links the on-chain batch through chain sync", async () => {
    const [orgRef, gridRef] = await Promise.all([
      orgRefFor(setup.orgId),
      gridRefFor(GRID_CELL),
    ]);
    const synced = await e2eSyncEvents(setup.db, [
      {
        ledger: 100,
        topic: e2eTopic("batch_created"),
        value: e2eMapValue({
          batch_id: nativeToScVal(7n, { type: "u64" }),
          org_ref: nativeToScVal(Buffer.from(orgRef, "hex"), { type: "bytes" }),
          grid_ref: nativeToScVal(Buffer.from(gridRef, "hex"), { type: "bytes" }),
          liability: nativeToScVal(batchSnapshot.liability, { type: "i128" }),
          merkle_root: nativeToScVal(Buffer.from(batchSnapshot.merkleRoot, "hex"), {
            type: "bytes",
          }),
          evaluation_ts: nativeToScVal(BigInt(batchSnapshot.evaluationTs), { type: "u64" }),
          threshold_mm_x100: nativeToScVal(batchSnapshot.thresholdMmX100, { type: "u32" }),
        }),
        txHash: "a".repeat(64),
      },
    ]);
    expect(synced).toStrictEqual({ handled: 1, skipped: 0 });

    const detail = await api.app.inject({
      method: "GET",
      url: `/api/batches/${batchId}`,
      headers: sessionAuth(),
    });
    expect(detail.statusCode).toBe(200);
    const body = detail.json() as {
      batch: { status: string; onchainBatchId: string | null };
    };
    expect(body.batch.status).toBe("active");
    expect(body.batch.onchainBatchId).toBe("7");
  });

  it("leaves a full audit trail and healthy ops counts", async () => {
    const rows = await setup.db.select({ action: auditLog.action }).from(auditLog);
    const actions = rows.map((row) => row.action).sort();
    for (const expected of [
      "auth.login",
      "batch.created",
      "batch.prepare",
      "batch.submitted",
      "farmers.imported",
      "invites.issued",
    ]) {
      expect(actions).toContain(expected);
    }

    const health = await api.app.inject({
      method: "GET",
      url: "/api/ops/health",
      headers: api.opsAuth,
    });
    expect(health.statusCode).toBe(200);
    const body = health.json() as {
      queues: { openBatches: number };
      sync: { lastLedger: string } | null;
    };
    expect(body.queues.openBatches).toBe(1);
    expect(body.sync?.lastLedger).toBe("100");
  });
});
