import { describe, it, expect } from "vitest";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";

/**
 * Pins the shared limiter's semantics (previously ~14 untested inline copies):
 * exact window boundaries, per-IP isolation, the deliberate "blocked requests
 * extend the block" behavior, and the trusted-header precedence of clientIp.
 * All clocks are explicit `now` values — no timers.
 */

const WINDOW = 60_000;

describe("createRateLimiter", () => {
  it("allows exactly `max` requests per window and blocks max+1", () => {
    const limited = createRateLimiter({ windowMs: WINDOW, max: 3 });
    expect(limited("a", 0)).toBe(false);
    expect(limited("a", 1)).toBe(false);
    expect(limited("a", 2)).toBe(false);
    expect(limited("a", 3)).toBe(true);
  });

  it("forgets requests older than the window", () => {
    const limited = createRateLimiter({ windowMs: WINDOW, max: 2 });
    limited("a", 0);
    limited("a", 1);
    // Both initial hits have aged out; the window is clear again.
    expect(limited("a", WINDOW + 1)).toBe(false);
    expect(limited("a", WINDOW + 2)).toBe(false);
    expect(limited("a", WINDOW + 3)).toBe(true);
  });

  it("isolates windows per IP", () => {
    const limited = createRateLimiter({ windowMs: WINDOW, max: 1 });
    expect(limited("a", 0)).toBe(false);
    expect(limited("a", 1)).toBe(true);
    expect(limited("b", 1)).toBe(false);
  });

  it("extends the block while a blocked client keeps hammering (deliberate)", () => {
    const limited = createRateLimiter({ windowMs: WINDOW, max: 1 });
    limited("a", 0); // allowed
    expect(limited("a", 100)).toBe(true); // blocked — but timestamp recorded
    // The t=0 hit has expired, but the blocked t=100 hit has not: still blocked.
    expect(limited("a", WINDOW + 50)).toBe(true);
    // Quiet for a full window after the last attempt → clear again.
    expect(limited("a", WINDOW + 50 + WINDOW + 1)).toBe(false);
  });

  it("evicts fully-expired IPs once the map passes the size threshold", () => {
    const limited = createRateLimiter({ windowMs: WINDOW, max: 5 });
    for (let i = 0; i < 5001; i++) limited(`ip-${i}`, 0);
    // All 5001 entries are expired at this point; the 5002nd insert triggers
    // cleanup, and the fresh IP must still be limited correctly afterwards.
    const now = WINDOW + 1;
    expect(limited("fresh", now)).toBe(false);
    for (let i = 0; i < 4; i++) limited("fresh", now + 1 + i);
    expect(limited("fresh", now + 10)).toBe(true);
  });
});

describe("clientIp", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost/api/test", { headers });

  it("prefers x-real-ip over x-forwarded-for", () => {
    expect(
      clientIp(req({ "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1" })),
    ).toBe("9.9.9.9");
  });

  it("uses the RIGHTMOST x-forwarded-for hop (proxy-appended, not client-spoofable)", () => {
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 7.7.7.7, 8.8.8.8" }))).toBe("8.8.8.8");
    // A spoofed leftmost entry must not become the bucket key.
    expect(clientIp(req({ "x-forwarded-for": "spoofed, 8.8.8.8" }))).toBe("8.8.8.8");
  });

  it('falls back to "local" with no headers', () => {
    expect(clientIp(req({}))).toBe("local");
  });
});
