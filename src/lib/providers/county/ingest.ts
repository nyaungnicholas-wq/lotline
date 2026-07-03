import "server-only";

/**
 * Polite government-site ingestion framework (DATA_STRATEGY.md §3/§4 — polite
 * gov-only ingestion). For counties that publish records only as HTML pages,
 * with the operator's explicit opt-in.
 *
 * HARD POLICY — this module only ever talks to GOVERNMENT sites:
 *   - The hostname MUST end in `.gov` or `.us`; anything else throws. Never
 *     commercial sites (no Zillow/Redfin/etc.), ever — that's a policy
 *     violation, not a fetch failure.
 *   - Always prefer an official API or bulk download when the county offers
 *     one (see la.ts / sf.ts); this exists ONLY for counties whose records
 *     live behind plain HTML.
 *   - robots.txt is fetched per host, cached, and respected (User-agent: *
 *     Disallow rules). If robots.txt can't be fetched, we treat the host as
 *     DISALLOWED — polite by default.
 *   - Per-host rate limit: 1 request / 10 seconds (in-memory; concurrent
 *     callers queue).
 *   - Honest User-Agent identifying the tool and a contact address.
 *   - 10s timeout, 500KB response cap.
 *
 * Failure semantics: policy violations (non-gov host, bad URL) THROW so a bug
 * can never quietly scrape the wrong site; network/robots/HTTP failures return
 * null so callers degrade gracefully.
 */

const RATE_LIMIT_MS = 10_000; // 1 request / 10s per host
const FETCH_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 500_000; // 500KB
const ROBOTS_MAX_BYTES = 100_000;
const ROBOTS_TTL_MS = 6 * 60 * 60 * 1000; // re-check robots.txt every 6h
const USER_AGENT =
  "LotlineCountyIngest/1.0 (property research; contact: admin@lotline.local)";

/** Hostname must be a government domain (.gov or .us). */
function isGovHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h.endsWith(".gov") || h.endsWith(".us");
}

/* ── per-host rate limiting (in-memory) ── */

const lastRequestAt = new Map<string, number>();
const hostQueue = new Map<string, Promise<void>>();

/** Serialize callers per host and space requests ≥ RATE_LIMIT_MS apart. */
function reserveSlot(host: string): Promise<void> {
  const prev = hostQueue.get(host) ?? Promise.resolve();
  const next = prev.then(async () => {
    const wait = (lastRequestAt.get(host) ?? 0) + RATE_LIMIT_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt.set(host, Date.now());
  });
  hostQueue.set(
    host,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

/* ── robots.txt (cached per host; failure ⇒ disallowed) ── */

/** disallow-prefix list for User-agent: * (and our own token); null = robots unavailable ⇒ disallow all. */
const robotsCache = new Map<string, { at: number; disallow: string[] | null }>();

function parseRobots(text: string): string[] {
  const disallow: string[] = [];
  let applies = false;
  let inAgentLines = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!inAgentLines) applies = false; // a new group starts
      inAgentLines = true;
      if (value === "*" || value.toLowerCase().startsWith("lotlinecountyingest"))
        applies = true;
    } else {
      inAgentLines = false;
      // Conservative: we honor Disallow and ignore more-specific Allow rules.
      if (applies && key === "disallow" && value) disallow.push(value);
    }
  }
  return disallow;
}

async function robotsDisallowList(origin: string, host: string): Promise<string[] | null> {
  const cached = robotsCache.get(host);
  if (cached && Date.now() - cached.at < ROBOTS_TTL_MS) return cached.disallow;

  let disallow: string[] | null = null;
  try {
    await reserveSlot(host); // robots fetches are rate-limited too
    const res = await fetch(`${origin}/robots.txt`, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/plain,*/*;q=0.5" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
      redirect: "follow",
    });
    if (res.ok) {
      disallow = parseRobots(await readCapped(res, ROBOTS_MAX_BYTES));
    } else if (res.status === 404 || res.status === 410) {
      disallow = []; // no robots.txt published ⇒ everything allowed
    } // other statuses (403/5xx) leave null ⇒ disallowed
  } catch {
    disallow = null; // unreachable ⇒ disallowed
  }
  robotsCache.set(host, { at: Date.now(), disallow });
  return disallow;
}

/* ── capped body reader ── */

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    const text = await res.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const buf = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const take = Math.min(chunk.byteLength, maxBytes - offset);
    buf.set(chunk.subarray(0, take), offset);
    offset += take;
    if (offset >= maxBytes) break;
  }
  return new TextDecoder().decode(buf);
}

/**
 * Fetch a page from an official government site, politely.
 *
 * Throws on policy violations (non-.gov/.us host, malformed URL). Returns null
 * on anything operational: robots disallows the path (or robots.txt is
 * unavailable), HTTP error, timeout, or a redirect that leaves government
 * domains.
 */
export async function politeGovFetch(
  url: string,
  opts?: { maxBytes?: number },
): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`politeGovFetch: malformed URL "${url}"`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new Error(`politeGovFetch: unsupported protocol "${u.protocol}"`);
  }
  if (!isGovHost(u.hostname)) {
    throw new Error(
      `politeGovFetch: refusing non-government host "${u.hostname}" — .gov/.us domains only, never commercial sites`,
    );
  }

  // robots.txt gate — unavailable robots means DISALLOWED.
  const disallow = await robotsDisallowList(u.origin, u.host);
  if (disallow === null) return null;
  const path = u.pathname || "/";
  if (disallow.some((prefix) => path.startsWith(prefix))) return null;

  await reserveSlot(u.host);
  try {
    const res = await fetch(u.toString(), {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/json;q=0.9,*/*;q=0.5",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
      redirect: "follow",
    });
    if (!res.ok) return null;
    // A redirect must not smuggle us off government domains.
    if (res.url) {
      const finalUrl = new URL(res.url);
      if (!isGovHost(finalUrl.hostname)) return null;
    }
    return await readCapped(res, opts?.maxBytes ?? DEFAULT_MAX_BYTES);
  } catch {
    return null;
  }
}
