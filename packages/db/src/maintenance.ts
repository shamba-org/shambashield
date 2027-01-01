import { and, eq, inArray, lte, ne, sql } from "drizzle-orm";
import type { Database } from "./client.ts";
import { auditLog } from "./schema/audit.ts";
import { loginAttempts } from "./schema/auth.ts";
import { webhookEvents } from "./schema/webhooks.ts";

/** Hard caps for public-facing throttle and webhook signature rows. */
export const LOGIN_ATTEMPTS_MAX_ROWS = 5_000;
export const WEBHOOK_EVENTS_MAX_ROWS = 5_000;
/** Read access records keep a bounded history instead of growing forever. */
export const READ_AUDIT_RETENTION_DAYS = 90;
export const READ_AUDIT_ACTIONS = ["farmers.listed"] as const;

function assertMaxRows(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer.`);
  }
  return value;
}

/** Delete read access audit rows older than the retention window. */
export async function purgeExpiredReadAuditLogs(
  db: Database,
  now: Date,
  retentionDays: number = READ_AUDIT_RETENTION_DAYS,
): Promise<number> {
  const days = assertMaxRows(retentionDays, "read audit retention days");
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1_000);
  const removed = await db
    .delete(auditLog)
    .where(
      and(
        inArray(auditLog.action, [...READ_AUDIT_ACTIONS]),
        lte(auditLog.createdAt, cutoff),
      ),
    )
    .returning({ id: auditLog.id });
  return removed.length;
}

/** Delete login throttle rows whose window has expired. */
export async function purgeExpiredLoginAttempts(
  db: Database,
  now: Date,
): Promise<number> {
  const removed = await db
    .delete(loginAttempts)
    .where(lte(loginAttempts.resetAt, now))
    .returning({ key: loginAttempts.key });
  return removed.length;
}

/** Keep only the newest login throttle rows, optionally protecting one key. */
export async function trimLoginAttempts(
  db: Database,
  maxRows: number = LOGIN_ATTEMPTS_MAX_ROWS,
  protectKey?: string,
): Promise<number> {
  const limit = assertMaxRows(maxRows, "login attempt cap");
  const excess = sql`${loginAttempts.key} in (
    select ${loginAttempts.key}
    from ${loginAttempts}
    order by ${loginAttempts.resetAt} desc, ${loginAttempts.key} desc
    offset ${limit}
  )`;
  const condition = protectKey
    ? and(ne(loginAttempts.key, protectKey), excess)
    : excess;
  const removed = await db
    .delete(loginAttempts)
    .where(condition)
    .returning({ key: loginAttempts.key });
  return removed.length;
}

/** Delete webhook signatures whose replay window has expired. */
export async function purgeExpiredWebhookEvents(
  db: Database,
  now: Date,
): Promise<number> {
  const removed = await db
    .delete(webhookEvents)
    .where(lte(webhookEvents.expiresAt, now))
    .returning({ id: webhookEvents.id });
  return removed.length;
}

/** Keep only the newest webhook signatures, optionally protecting one row. */
export async function trimWebhookEvents(
  db: Database,
  maxRows: number = WEBHOOK_EVENTS_MAX_ROWS,
  protectId?: string,
): Promise<number> {
  const limit = assertMaxRows(maxRows, "webhook event cap");
  const excess = sql`${webhookEvents.id} in (
    select ${webhookEvents.id}
    from ${webhookEvents}
    order by ${webhookEvents.receivedAt} desc, ${webhookEvents.id} desc
    offset ${limit}
  )`;
  const condition = protectId
    ? and(ne(webhookEvents.id, protectId), excess)
    : excess;
  const removed = await db
    .delete(webhookEvents)
    .where(condition)
    .returning({ id: webhookEvents.id });
  return removed.length;
}

export interface CleanupResult {
  expiredLoginAttempts: number;
  trimmedLoginAttempts: number;
  expiredWebhookEvents: number;
  trimmedWebhookEvents: number;
  expiredReadAuditLogs: number;
}

export interface CleanupOptions {
  loginAttemptsMaxRows?: number;
  webhookEventsMaxRows?: number;
  readAuditRetentionDays?: number;
}

/** Scheduled cleanup for expired rows and any excess above the hard caps. */
export async function cleanupAuthAndWebhookRows(
  db: Database,
  now: Date = new Date(),
  options: CleanupOptions = {},
): Promise<CleanupResult> {
  const expiredLoginAttempts = await purgeExpiredLoginAttempts(db, now);
  const trimmedLoginAttempts = await trimLoginAttempts(
    db,
    options.loginAttemptsMaxRows ?? LOGIN_ATTEMPTS_MAX_ROWS,
  );
  const expiredWebhookEvents = await purgeExpiredWebhookEvents(db, now);
  const trimmedWebhookEvents = await trimWebhookEvents(
    db,
    options.webhookEventsMaxRows ?? WEBHOOK_EVENTS_MAX_ROWS,
  );
  const expiredReadAuditLogs = await purgeExpiredReadAuditLogs(
    db,
    now,
    options.readAuditRetentionDays ?? READ_AUDIT_RETENTION_DAYS,
  );
  return {
    expiredLoginAttempts,
    trimmedLoginAttempts,
    expiredWebhookEvents,
    trimmedWebhookEvents,
    expiredReadAuditLogs,
  };
}
