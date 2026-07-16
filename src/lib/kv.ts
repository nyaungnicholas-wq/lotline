import "server-only";
import { promises as fs } from "fs";
import path from "path";

/**
 * Tiny swappable KV store for the money counters (RentCast + LLM spend caps).
 *
 * Set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (free Upstash account)
 * to make spend caps serverless-safe — REQUIRED before any Vercel deploy.
 * Without them, falls back to a local file (fine for single-instance only).
 *
 * Two backends, chosen by env at call time:
 *   - "upstash": Upstash Redis REST API. INCRBY is atomic ACROSS instances, so
 *     the monthly cap is a real shared budget on serverless — no per-cold-start
 *     reset, no CAP × instances overshoot.
 *   - "file": a single JSON object in .lotline-kv.json, guarded by the same
 *     serialized read-modify-write lock the rest of the app uses. Behavior for a
 *     single local instance is identical to the old per-counter files — nothing
 *     changes for dev.
 *
 * The interface is intentionally minimal: get / set / incrBy is all the spend
 * guards need.
 */

export type KvBackend = "upstash" | "file";

function upstashEnv(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return { url: url.replace(/\/+$/, ""), token };
  return null;
}

/** Which backend a call would use right now. "file" unless Upstash env is set. */
export function kvBackend(): KvBackend {
  return upstashEnv() ? "upstash" : "file";
}

/* ── Upstash REST backend ──
 * The REST API takes a command as a JSON array in the POST body, e.g.
 * ["INCRBY","key","1"], and replies { result: <value> }. Auth is a bearer
 * token. We keep it to GET / SET / INCRBY. */

async function upstashCommand(cmd: (string | number)[]): Promise<unknown> {
  const env = upstashEnv();
  if (!env) throw new Error("Upstash not configured");
  const res = await fetch(env.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Upstash ${cmd[0]} failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as { result?: unknown; error?: string };
  if (data.error) throw new Error(`Upstash ${cmd[0]} error: ${data.error}`);
  return data.result;
}

/* ── Local-file backend ──
 * One JSON object in .lotline-kv.json, serialized read-modify-write so
 * concurrent incrBy calls can't lose an update (same lock pattern as
 * submissions.ts / the old usage counters). */

const FILE = path.join(process.cwd(), ".lotline-kv.json");
type Store = Record<string, string>;

// In-process cache of the parsed store, validated against the file's mtime+size
// on every access. The lock only serializes THIS process — the dev server and
// the launchd production server can both have this file open, so a blind
// first-read snapshot would let one process's set()/incrBy() persist a stale
// full store and erase the other's spend counters, submissions, and workspace
// blobs. A stat() per access keeps the parse-avoidance win (the Street View
// metadata path alone issues dozens of gets per listings-grid view) while any
// external write invalidates the cache.
let cachedStore: Store | null = null;
let cachedStat: { mtimeMs: number; size: number } | null = null;

async function readFileStore(): Promise<Store> {
  let stat: { mtimeMs: number; size: number };
  try {
    const s = await fs.stat(FILE);
    stat = { mtimeMs: s.mtimeMs, size: s.size };
  } catch {
    cachedStat = null;
    return (cachedStore = {}); // missing file = empty store (first run)
  }
  if (
    cachedStore &&
    cachedStat &&
    cachedStat.mtimeMs === stat.mtimeMs &&
    cachedStat.size === stat.size
  ) {
    return cachedStore;
  }
  let raw: string;
  try {
    raw = await fs.readFile(FILE, "utf8");
  } catch {
    cachedStat = null;
    return (cachedStore = {}); // vanished between stat and read — same as missing
  }
  try {
    const s = JSON.parse(raw) as Store;
    if (!s || typeof s !== "object" || Array.isArray(s)) throw new Error("bad shape");
    // stat was taken BEFORE the read: if another process wrote in between, the
    // recorded stat mismatches on the next access and forces a re-read — the
    // failure mode is one redundant read, never a trusted-stale cache.
    cachedStat = stat;
    return (cachedStore = s);
  } catch {
    // A present-but-unreadable store must NOT silently reset every counter to
    // zero (that would hand out fresh spend budget), and the next write must
    // not clobber it — this one file also holds submissions and workspace
    // blobs. Move it aside FIRST so it stays recoverable, then start empty.
    const backup = `${FILE}.corrupt-${Date.now()}`;
    await fs.rename(FILE, backup).catch(() => undefined);
    console.error(
      `[kv] .lotline-kv.json is unreadable — preserved as ${path.basename(backup)}, starting empty.`,
    );
    cachedStat = null;
    return (cachedStore = {});
  }
}

async function writeFileStore(s: Store): Promise<void> {
  // Write-to-temp + rename so a crash/disk-full mid-write can never leave the
  // store truncated (rename is atomic on POSIX) — readers see the old or the
  // new file, never a partial one.
  const tmp = `${FILE}.tmp-${process.pid}`;
  try {
    await fs.writeFile(tmp, JSON.stringify(s), "utf8");
    // Stat the temp file BEFORE the rename (rename preserves mtime/size), so the
    // recorded stat can only ever describe OUR bytes — never a write that another
    // process lands right after the rename.
    const st = await fs.stat(tmp);
    await fs.rename(tmp, FILE);
    cachedStore = s;
    cachedStat = { mtimeMs: st.mtimeMs, size: st.size };
  } catch (err) {
    console.error("[kv] failed to persist .lotline-kv.json:", err);
    await fs.unlink(tmp).catch(() => undefined);
    // The in-memory object now holds values that never reached disk. Drop the
    // cache so the next access re-reads disk truth — and so a retried set()
    // isn't swallowed by the value-unchanged fast path.
    cachedStore = null;
    cachedStat = null;
  }
}

// Serialize the file read-modify-write so two concurrent incrBy calls can't
// both read the same base value and lose one increment (TOCTOU).
let fileChain: Promise<unknown> = Promise.resolve();
function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = fileChain.then(fn, fn);
  fileChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/* ── Public KV interface ── */

/** Read a key. Returns null when the key is absent. */
export async function get(key: string): Promise<string | null> {
  if (kvBackend() === "upstash") {
    const r = await upstashCommand(["GET", key]);
    return r == null ? null : String(r);
  }
  return withFileLock(async () => {
    const store = await readFileStore();
    return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
  });
}

/** Write a key. */
export async function set(key: string, val: string): Promise<void> {
  if (kvBackend() === "upstash") {
    await upstashCommand(["SET", key, val]);
    return;
  }
  await withFileLock(async () => {
    const store = await readFileStore();
    if (store[key] === val) return; // unchanged — skip the full-file rewrite
    store[key] = val;
    await writeFileStore(store);
  });
}

/**
 * Atomically add `n` to the integer at `key` (creating it at 0 first) and
 * return the NEW value. This is the primitive the spend guards reserve budget
 * with — on Upstash it's atomic across instances; on the file backend it's
 * serialized through the lock so it's atomic within the single instance.
 */
export async function incrBy(key: string, n: number): Promise<number> {
  if (kvBackend() === "upstash") {
    const r = await upstashCommand(["INCRBY", key, Math.trunc(n)]);
    return Number(r);
  }
  return withFileLock(async () => {
    const store = await readFileStore();
    const cur = Number(store[key] ?? "0") || 0;
    const next = cur + Math.trunc(n);
    store[key] = String(next);
    await writeFileStore(store);
    return next;
  });
}
