import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

// kv.ts is a server-only module; neutralize the guard for this node-env test.
vi.mock("server-only", () => ({}));

/**
 * Pins the file backend's cross-process honesty: the in-process cache must be
 * validated against the file's mtime+size, because the dev server and the
 * launchd production server can BOTH hold .lotline-kv.json open. A write from
 * the other process must be picked up on the next access — never clobbered by
 * a stale first-read snapshot (spend counters, submissions, workspace blobs).
 *
 * Every "external" write here uses a different byte length so the size check
 * trips even on filesystems with coarse mtime granularity.
 */

let dir: string;
let kv: typeof import("@/lib/kv");

const storeFile = () => path.join(dir, ".lotline-kv.json");

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "lotline-kv-test-"));
  // FILE is derived from process.cwd() at import time — point it at the temp
  // dir and re-import for a fresh module (fresh cache) per test.
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  vi.resetModules();
  kv = await import("@/lib/kv");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(dir, { recursive: true, force: true });
});

describe("kv file backend", () => {
  it("uses the file backend without Upstash env and round-trips set/get", async () => {
    expect(kv.kvBackend()).toBe("file");
    expect(await kv.get("k")).toBeNull();
    await kv.set("k", "v1");
    expect(await kv.get("k")).toBe("v1");
  });

  it("picks up an external file change instead of trusting the cached snapshot", async () => {
    await kv.set("counter", "5");
    expect(await kv.get("counter")).toBe("5"); // cache is warm now
    // Simulate the OTHER server process writing the shared file.
    await fs.writeFile(storeFile(), JSON.stringify({ counter: "1234" }), "utf8");
    expect(await kv.get("counter")).toBe("1234");
  });

  it("does not clobber keys another process added when it writes next", async () => {
    await kv.set("mine", "a");
    await fs.writeFile(
      storeFile(),
      JSON.stringify({ mine: "a", theirs: "important" }),
      "utf8",
    );
    await kv.set("mine", "bb"); // read-modify-write must re-read disk first
    const persisted = JSON.parse(await fs.readFile(storeFile(), "utf8"));
    expect(persisted).toEqual({ mine: "bb", theirs: "important" });
  });

  it("incrBy builds on an externally-updated base value", async () => {
    expect(await kv.incrBy("spend", 1)).toBe(1); // warms the cache
    await fs.writeFile(storeFile(), JSON.stringify({ spend: "10" }), "utf8");
    expect(await kv.incrBy("spend", 1)).toBe(11);
    expect(await kv.get("spend")).toBe("11");
  });
});
