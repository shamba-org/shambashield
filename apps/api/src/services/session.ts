import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { authCodes, users, type Database } from "@shambashield/db";
import { SignJWT, jwtVerify } from "jose";
import { and, eq, isNull } from "drizzle-orm";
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
  check(email: string): void;
  recordFailure(email: string): void;
  recordSuccess(email: string): void;
}

/** In-memory login throttle. A Redis throttle replaces this past the pilot. */
export function createLoginThrottle(
  maxAttempts = 10,
  windowMs = 10 * 60_000,
  now: () => number = Date.now,
): LoginThrottle {
  const attempts = new Map<string, { count: number; resetAt: number }>();
  const keyFor = (email: string) => email.trim().toLowerCase();
  return {
    check(email: string): void {
      const entry = attempts.get(keyFor(email));
      if (entry && entry.resetAt > now() && entry.count >= maxAttempts) {
        throw new ApiProblem(
          429,
          "RATE_LIMITED",
          "Too many login attempts. Try again later.",
        );
      }
    },
    recordFailure(email: string): void {
      const key = keyFor(email);
      const entry = attempts.get(key);
      if (!entry || entry.resetAt <= now()) {
        attempts.set(key, { count: 1, resetAt: now() + windowMs });
        return;
      }
      entry.count += 1;
    },
    recordSuccess(email: string): void {
      attempts.delete(keyFor(email));
    },
  };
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

/** Redeem one invite code for a 12-hour session token. */
export async function loginWithCode(
  db: Database,
  email: string,
  code: string,
  secret: string,
  throttle: LoginThrottle,
): Promise<LoginResult> {
  const normalized = email.trim().toLowerCase();
  throttle.check(normalized);

  const userRows = await db
    .select({ id: users.id, email: users.email, status: users.status })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);
  const user = userRows[0];
  if (user === undefined) {
    throttle.recordFailure(normalized);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }
  if (user.status === "disabled") {
    throttle.recordFailure(normalized);
    throw new ApiProblem(403, "ACCOUNT_DISABLED", "This account is disabled.");
  }

  const codeRows = await db
    .select({ id: authCodes.id, codeHash: authCodes.codeHash, expiresAt: authCodes.expiresAt })
    .from(authCodes)
    .where(and(eq(authCodes.userId, user.id), isNull(authCodes.usedAt)));
  const match = codeRows.find((row) => codesEqual(row.codeHash, hashInviteCode(code)));
  if (match === undefined || match.expiresAt.getTime() <= Date.now()) {
    throttle.recordFailure(normalized);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }

  await db
    .update(authCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(authCodes.id, match.id), isNull(authCodes.usedAt)));
  throttle.recordSuccess(normalized);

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

  const token = await signSessionToken(secret, { userId: user.id, email: user.email });
  return {
    token,
    user: { userId: user.id, email: user.email },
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
    .select({ id: users.id, email: users.email, status: users.status })
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);
  const user = userRows[0];
  if (user === undefined || user.status === "disabled") {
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
  const token = await signSessionToken(secret, { userId: user.id, email: user.email });
  return {
    token,
    user: { userId: user.id, email: user.email },
    expiresAt: new Date(Date.now() + TOKEN_TTL_HOURS * 3_600_000).toISOString(),
  };
}

export async function signSessionToken(secret: string, user: SessionUser): Promise<string> {
  return new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuer(TOKEN_ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_HOURS}h`)
    .sign(new TextEncoder().encode(secret));
}

/** Verify API-issued session tokens for the authenticate hook. */
export function createJwtVerifier(secret: string): SessionVerifier {
  return {
    async verify(token: string): Promise<SessionUser | null> {
      try {
        const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
          issuer: TOKEN_ISSUER,
        });
        if (typeof payload["sub"] !== "string" || typeof payload["email"] !== "string") {
          return null;
        }
        return { userId: payload["sub"], email: payload["email"] };
      } catch {
        return null;
      }
    },
  };
}
