import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import {
  LOGIN_ATTEMPTS_MAX_ROWS,
  authCodes,
  loginAttempts,
  purgeExpiredLoginAttempts,
  trimLoginAttempts,
  users,
  type Database,
} from "@shambashield/db";
import { SignJWT, jwtVerify } from "jose";
import { and, eq, isNull, sql } from "drizzle-orm";
import { ApiProblem } from "../lib/http.ts";
import { newId } from "../lib/ids.ts";
import type { SessionUser, SessionVerifier } from "../plugins/auth.ts";
import { writeAuditRecord } from "./audit.ts";

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 12;
const CODE_TTL_HOURS = 24;
const TOKEN_TTL_HOURS = 12;
const TOKEN_ISSUER = "shambashield-api";

export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

function codesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface LoginThrottle {
  check(key: string): Promise<void>;
  recordFailure(key: string): Promise<void>;
  recordSuccess(key: string): Promise<void>;
}

export interface LoginThrottleStore {
  get(key: string): Promise<{ count: number; resetAt: Date } | null>;
  increment(key: string, now: Date, resetAt: Date): Promise<void>;
  clear(key: string): Promise<void>;
}

/** Login throttle logic over a shared store. */
export function createLoginThrottle(
  store: LoginThrottleStore,
  maxAttempts = 10,
  windowMs = 10 * 60_000,
  now: () => number = Date.now,
): LoginThrottle {
  const keyFor = (key: string) => key.trim().toLowerCase();
  return {
    async check(key: string): Promise<void> {
      const entry = await store.get(keyFor(key));
      if (entry && entry.resetAt.getTime() > now() && entry.count >= maxAttempts) {
        throw new ApiProblem(
          429,
          "RATE_LIMITED",
          "Too many login attempts. Try again later.",
        );
      }
    },
    async recordFailure(key: string): Promise<void> {
      const at = new Date(now());
      await store.increment(keyFor(key), at, new Date(now() + windowMs));
    },
    async recordSuccess(key: string): Promise<void> {
      await store.clear(keyFor(key));
    },
  };
}

/** PostgreSQL login throttle shared by all API instances. */
export function createDbLoginThrottle(
  db: Database,
  maxAttempts = 10,
  windowMs = 10 * 60_000,
  now: () => number = Date.now,
  maxRows: number = LOGIN_ATTEMPTS_MAX_ROWS,
): LoginThrottle {
  return createLoginThrottle(
    {
      async get(key) {
        const rows = await db
          .select({ count: loginAttempts.count, resetAt: loginAttempts.resetAt })
          .from(loginAttempts)
          .where(eq(loginAttempts.key, key))
          .limit(1);
        return rows[0] ?? null;
      },
      async increment(key, at, resetAt) {
        await purgeExpiredLoginAttempts(db, at);
        await db
          .insert(loginAttempts)
          .values({ key, count: 1, resetAt })
          .onConflictDoUpdate({
            target: loginAttempts.key,
            set: {
              count: sql`CASE WHEN ${loginAttempts.resetAt} <= ${at} THEN 1 ELSE ${loginAttempts.count} + 1 END`,
              resetAt: sql`CASE WHEN ${loginAttempts.resetAt} <= ${at} THEN ${resetAt} ELSE ${loginAttempts.resetAt} END`,
            },
          });
        await trimLoginAttempts(db, maxRows, key);
      },
      async clear(key) {
        await db.delete(loginAttempts).where(eq(loginAttempts.key, key));
      },
    },
    maxAttempts,
    windowMs,
    now,
  );
}

export interface IssuedInvite {
  userId: string;
  email: string;
  code: string;
  expiresAt: string;
}

/**
 * Issue a single-use invite code. Creates the user as invited on
 * first issue. The plaintext code returns once and is never stored.
 */
export async function issueInviteCode(
  db: Database,
  email: string,
  actorUserId: string,
): Promise<IssuedInvite> {
  const normalized = email.trim().toLowerCase();
  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(eq(users.email, normalized))
      .limit(1);
    let userId = existing[0]?.id;
    if (userId === undefined) {
      userId = newId();
      await tx.insert(users).values({
        id: userId,
        email: normalized,
        name: null,
        status: "invited",
      });
    } else if (existing[0]?.status === "disabled") {
      throw new ApiProblem(403, "ACCOUNT_DISABLED", "This account is disabled.");
    }

    const code = generateInviteCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_HOURS * 3_600_000);
    await tx.insert(authCodes).values({
      id: newId(),
      userId,
      codeHash: hashInviteCode(code),
      expiresAt,
    });
    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId: null,
      action: "invites.issued",
      entityType: "user",
      entityId: userId,
      metadata: {},
    });
    return { userId, email: normalized, code, expiresAt: expiresAt.toISOString() };
  });
}

export interface LoginResult {
  token: string;
  user: SessionUser;
  expiresAt: string;
}

function toSessionUser(row: { id: string; email: string; readOnly: boolean }): SessionUser {
  return row.readOnly
    ? { userId: row.id, email: row.email, readOnly: true }
    : { userId: row.id, email: row.email };
}

/** Redeem one invite code for a 12-hour session token. */
export async function loginWithCode(
  db: Database,
  email: string,
  code: string,
  secret: string,
  throttle: LoginThrottle,
  clientKey?: string,
): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  const userRows = await db
    .select({
      id: users.id,
      email: users.email,
      status: users.status,
      readOnly: users.readOnly,
    })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);
  const user = userRows[0];
  const client = clientKey?.trim().toLowerCase();
  // Random emails share one caller-scoped bucket, so guessing addresses
  // cannot create a new database row per address.
  const throttleKey = client
    ? user
      ? `user:${client}:${normalized}`
      : `unknown:${client}`
    : `email:${normalized}`;
  await throttle.check(throttleKey);
  if (user === undefined) {
    await throttle.recordFailure(throttleKey);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }
  if (user.status === "disabled") {
    await throttle.recordFailure(throttleKey);
    throw new ApiProblem(403, "ACCOUNT_DISABLED", "This account is disabled.");
  }

  const codeRows = await db
    .select({ id: authCodes.id, codeHash: authCodes.codeHash, expiresAt: authCodes.expiresAt })
    .from(authCodes)
    .where(and(eq(authCodes.userId, user.id), isNull(authCodes.usedAt)));
  const match = codeRows.find((row) => codesEqual(row.codeHash, hashInviteCode(code)));
  if (match === undefined || match.expiresAt.getTime() <= Date.now()) {
    await throttle.recordFailure(throttleKey);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }

  const claimed = await db
    .update(authCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(authCodes.id, match.id), isNull(authCodes.usedAt)))
    .returning({ id: authCodes.id });
  if (claimed.length === 0) {
    await throttle.recordFailure(throttleKey);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }
  await throttle.recordSuccess(throttleKey);

  if (user.status === "invited") {
    await db.update(users).set({ status: "active" }).where(eq(users.id, user.id));
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: user.id,
    orgId: null,
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    metadata: {},
  });

  const sessionUser = toSessionUser(user);
  const token = await signSessionToken(secret, sessionUser);
  return {
    token,
    user: sessionUser,
    expiresAt: new Date(Date.now() + TOKEN_TTL_HOURS * 3_600_000).toISOString(),
  };
}

/** Sign in a configured public demo account without an invite code. */
export async function loginAsDemoUser(
  db: Database,
  email: string,
  secret: string,
): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  const userRows = await db
    .select({
      id: users.id,
      email: users.email,
      status: users.status,
      readOnly: users.readOnly,
    })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);
  const user = userRows[0];
  if (user === undefined || user.status === "disabled" || !user.readOnly) {
    throw new ApiProblem(404, "DEMO_LOGIN_UNAVAILABLE", "Demo workspace is not available.");
  }
  if (user.status === "invited") {
    await db.update(users).set({ status: "active" }).where(eq(users.id, user.id));
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: user.id,
    orgId: null,
    action: "auth.demo_login",
    entityType: "user",
    entityId: user.id,
    metadata: {},
  });
  const sessionUser = toSessionUser(user);
  const token = await signSessionToken(secret, sessionUser);
  return {
    token,
    user: sessionUser,
    expiresAt: new Date(Date.now() + TOKEN_TTL_HOURS * 3_600_000).toISOString(),
  };
}

export async function signSessionToken(secret: string, user: SessionUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    ...(user.readOnly === true ? { readOnly: true } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuer(TOKEN_ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_HOURS}h`)
    .sign(new TextEncoder().encode(secret));
}

/** Verify API-issued session tokens and check the current user state. */
export function createJwtVerifier(secret: string, db?: Database): SessionVerifier {
  if (!db && process.env["NODE_ENV"] === "production") {
    throw new Error("createJwtVerifier requires a database in production.");
  }
  return {
    async verify(token: string): Promise<SessionUser | null> {
      try {
        const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
          issuer: TOKEN_ISSUER,
        });
        const userId = payload["sub"];
        if (typeof userId !== "string" || typeof payload["email"] !== "string") {
          return null;
        }
        if (!db) {
          return payload["readOnly"] === true
            ? { userId, email: payload["email"], readOnly: true }
            : { userId, email: payload["email"] };
        }
        const rows = await db
          .select({
            id: users.id,
            email: users.email,
            status: users.status,
            readOnly: users.readOnly,
          })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        const row = rows[0];
        if (!row || row.status !== "active") {
          return null;
        }
        return toSessionUser(row);
      } catch {
        return null;
      }
    },
  };
}
