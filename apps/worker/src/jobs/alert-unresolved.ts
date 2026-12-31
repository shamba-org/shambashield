import type { CoverPoolClient } from "@shambashield/stellar";
import type { AlertStore } from "../chain/alert-store.ts";
import { sendOpsAlert, type OpsAlertInput } from "../lib/alerts.ts";
import { idempotencyKey } from "../lib/jobs.ts";

export function alertUnresolvedKey(batchId: string, state: string): string {
  return idempotencyKey("alert", batchId, state);
}

/** Minimal Horizon surface for the keeper balance check. */
export interface KeeperBalanceReader {
  getAccount(
    address: string,
  ): Promise<{ balances: Array<{ assetType: string; balance?: string }> }>;
}

export interface AlertUnresolvedDeps {
  store: AlertStore;
  client: Pick<CoverPoolClient, "getPoolState">;
  accountServer: KeeperBalanceReader;
  keeperAddress: string;
  /** Stroops of native XLM below which the keeper is critical. Default 5 XLM. */
  minKeeperStroops?: bigint;
  /** Hours past evaluation before an open batch counts as stalled. Default 48. */
  stallHours?: number;
  /** Hours before a firing condition alerts again. Default 24. */
  cooldownHours?: number;
  limit?: number;
  sendAlert?: (alert: OpsAlertInput) => Promise<void>;
  now?: () => Date;
}

export interface AlertUnresolvedResult {
  action: "checked";
  sent: number;
  suppressed: number;
  codes: string[];
}

export type AlertErrorCode = "CHAIN_READ_FAILED";

export class AlertUnresolvedError extends Error {
  readonly code: AlertErrorCode;

  constructor(code: AlertErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AlertUnresolvedError";
    this.code = code;
  }
}

const DEFAULT_MIN_KEEPER_STROOPS = 5_0000000n;
const DEFAULT_STALL_HOURS = 48;
const DEFAULT_COOLDOWN_HOURS = 24;
const DEFAULT_LIMIT = 25;

/** Alert operations about stalled batches, low keeper XLM, or open exceptions. */
export async function runAlertUnresolved(deps: AlertUnresolvedDeps): Promise<AlertUnresolvedResult> {
  const minKeeperStroops = deps.minKeeperStroops ?? DEFAULT_MIN_KEEPER_STROOPS;
  const stallHours = deps.stallHours ?? DEFAULT_STALL_HOURS;
  const cooldownHours = deps.cooldownHours ?? DEFAULT_COOLDOWN_HOURS;
  const limit = deps.limit ?? DEFAULT_LIMIT;
  if (stallHours < 0 || cooldownHours < 0 || !Number.isInteger(limit) || limit < 1) {
    throw new RangeError("stallHours and cooldownHours must be >= 0 and limit >= 1.");
  }
  const sendAlert = deps.sendAlert ?? sendOpsAlert;
  const now = deps.now ?? (() => new Date());

  const firing: Array<{ dedupeKey: string; alert: OpsAlertInput }> = [];

  const snapshot = await deps.store.loadLatestSnapshot();
  if (snapshot && snapshot.status === "difference") {
    firing.push({
      dedupeKey: idempotencyKey("alert-reconcile", snapshot.date),
      alert: {
        code: "RECONCILE_DIFFERENCE",
        severity: "critical",
        entityId: snapshot.date,
        message: `reconciliation for ${snapshot.date} differs by ${snapshot.difference} stroops.`,
      },
    });
  }

  const pool = await readPool(deps);
  if (pool.usdcFrozen) {
    firing.push({
      dedupeKey: idempotencyKey("alert-usdc-frozen"),
      alert: {
        code: "USDC_FROZEN",
        severity: "critical",
        message: "the pool USDC balance is frozen by the issuer.",
      },
    });
  }

  const balance = await readKeeperBalance(deps);
  if (balance < minKeeperStroops) {
    firing.push({
      dedupeKey: idempotencyKey("alert-keeper-low"),
      alert: {
        code: "KEEPER_XLM_LOW",
        severity: "critical",
        entityId: deps.keeperAddress,
        message: `keeper holds ${balance} stroops, below ${minKeeperStroops}.`,
      },
    });
  }

  const stalled = await deps.store.loadStalledBatches(
    new Date(now().getTime() - stallHours * 3_600_000),
    limit,
  );
  for (const batch of stalled) {
    firing.push({
      dedupeKey: alertUnresolvedKey(batch.id, batch.status),
      alert: {
        code: "BATCH_STALLED",
        severity: "warning",
        entityId: batch.id,
        message: `batch ${batch.id} stalled in ${batch.status}.`,
      },
    });
  }

  const exceptions = await deps.store.loadOpenExceptions(limit);
  for (const row of exceptions) {
    firing.push({
      dedupeKey: idempotencyKey("alert-exception", row.enrollmentId),
      alert: {
        code: "CLAIM_EXCEPTION",
        severity: "warning",
        entityId: row.enrollmentId,
        message: `enrollment ${row.enrollmentId} needs manual review.`,
      },
    });
  }

  let sent = 0;
  let suppressed = 0;
  const codes: string[] = [];
  for (const item of firing) {
    const previous = await deps.store.loadAlert(item.dedupeKey);
    if (previous && isCoolingDown(previous.sentAt, now(), cooldownHours)) {
      suppressed += 1;
      continue;
    }
    await sendAlert(item.alert);
    await deps.store.saveAlert({
      dedupeKey: item.dedupeKey,
      code: item.alert.code,
      severity: item.alert.severity,
      entityId: item.alert.entityId ?? null,
      message: item.alert.message,
      sentAt: now(),
    });
    sent += 1;
    codes.push(item.alert.code);
  }
  return { action: "checked", sent, suppressed, codes };
}

function isCoolingDown(sentAt: Date, now: Date, cooldownHours: number): boolean {
  return sentAt.getTime() > now.getTime() - cooldownHours * 3_600_000;
}

async function readPool(deps: AlertUnresolvedDeps) {
  try {
    return await deps.client.getPoolState();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new AlertUnresolvedError(
      "CHAIN_READ_FAILED",
      `failed to read pool state: ${detail}`,
      { cause: error },
    );
  }
}

async function readKeeperBalance(deps: AlertUnresolvedDeps): Promise<bigint> {
  let account;
  try {
    account = await deps.accountServer.getAccount(deps.keeperAddress);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new AlertUnresolvedError(
      "CHAIN_READ_FAILED",
      `failed to read keeper account: ${detail}`,
      { cause: error },
    );
  }
  const native = account.balances.find((entry) => entry.assetType === "native");
  if (!native?.balance) {
    return 0n;
  }
  return parseStroops(native.balance);
}

/** Parse a Horizon decimal balance to stroops without float math. */
export function parseStroops(balance: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(balance.trim());
  if (!match) {
    throw new RangeError(`invalid balance ${JSON.stringify(balance)}.`);
  }
  const whole = BigInt(match[1]!);
  const frac = BigInt((match[2] ?? "").padEnd(7, "0") || "0");
  return whole * 1_0000000n + frac;
}
