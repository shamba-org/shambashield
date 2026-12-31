import { describe, expect, it } from "vitest";
import { ApiProblem } from "../src/lib/http.ts";
import {
  createJwtVerifier,
  createLoginThrottle,
  generateInviteCode,
  hashInviteCode,
  signSessionToken,
} from "../src/services/session.ts";

const SECRET = "test-secret-that-is-long-enough-1234";

describe("invite codes", () => {
  it("generates unambiguous 12-character codes", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const code = generateInviteCode();
      expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$/);
      seen.add(code);
    }
    expect(seen.size).toBe(50);
  });

  it("hashes deterministically", () => {
    expect(hashInviteCode("ABC")).toBe(hashInviteCode("ABC"));
    expect(hashInviteCode("ABC")).not.toBe(hashInviteCode("ABD"));
    expect(hashInviteCode("ABC")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("login throttle", () => {
  it("allows under the cap and blocks past it", () => {
    let now = 1_000_000;
    const throttle = createLoginThrottle(3, 60_000, () => now);

    throttle.recordFailure("a@test.dev");
    throttle.recordFailure("a@test.dev");
    expect(() => throttle.check("a@test.dev")).not.toThrow();
    throttle.recordFailure("a@test.dev");
    expect(() => throttle.check("a@test.dev")).toThrow(ApiProblem);
    try {
      throttle.check("a@test.dev");
      expect.unreachable();
    } catch (error) {
      expect((error as ApiProblem).code).toBe("RATE_LIMITED");
    }

    now += 61_000;
    expect(() => throttle.check("a@test.dev")).not.toThrow();
  });

  it("clears on success and isolates emails", () => {
    const throttle = createLoginThrottle(1, 60_000);
    throttle.recordFailure("a@test.dev");
    expect(() => throttle.check("a@test.dev")).toThrow(ApiProblem);
    expect(() => throttle.check("b@test.dev")).not.toThrow();
    throttle.recordSuccess("a@test.dev");
    expect(() => throttle.check("a@test.dev")).not.toThrow();
  });
});

describe("session JWT", () => {
  it("round-trips a signed token", async () => {
    const verifier = createJwtVerifier(SECRET);
    const token = await signSessionToken(SECRET, {
      userId: "user-1",
      email: "user@test.dev",
    });
    await expect(verifier.verify(token)).resolves.toStrictEqual({
      userId: "user-1",
      email: "user@test.dev",
    });
  });

  it("rejects tampered, foreign, and malformed tokens", async () => {
    const verifier = createJwtVerifier(SECRET);
    const token = await signSessionToken(SECRET, {
      userId: "user-1",
      email: "user@test.dev",
    });

    const tampered = `${token.slice(0, -2)}aa`;
    await expect(verifier.verify(tampered)).resolves.toBeNull();

    const foreign = await signSessionToken("a-different-secret-with-32-chars!!", {
      userId: "user-1",
      email: "user@test.dev",
    });
    await expect(verifier.verify(foreign)).resolves.toBeNull();
    await expect(verifier.verify("not-a-token")).resolves.toBeNull();
    await expect(verifier.verify("")).resolves.toBeNull();
  });
});
