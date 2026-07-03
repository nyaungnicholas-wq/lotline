import { NextResponse } from "next/server";
import { getProvider } from "@/lib/providers";
import {
  runConcierge,
  type ChatMessage,
  type ConciergeMode,
  type ConciergePrefs,
} from "@/lib/ai/concierge";
import { ClaudeCapError, getClaudeUsage, hasClaudeKey } from "@/lib/ai/claude-guard";
import { RentCastCapError } from "@/lib/providers/rentcast-guard";

/**
 * POST /api/concierge — one Concierge turn.
 * Body: { messages: [{role, content}], propertyId?: string, mode: "pro"|"guide",
 *         prefs?: { market?: {city, state}, budgetMax?, focus?, notes? } }
 *
 * prefs is the client's saved workspace profile — sanitized strictly below
 * before it can influence a prompt; anything malformed is silently dropped.
 *
 * Per-IP rate limited here; the global proxy.ts backstop also covers this
 * route. Claude calls are hard-capped by the claude-guard monthly counter.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 20;
const MAX_MESSAGES = 16;
const MAX_CONTENT = 2000;
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return recent.length > MAX_REQ_PER_WINDOW;
}

const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, MAX_CONTENT)
    .trim();

/* ── prefs sanitization (never trust the client payload) ── */

const CITY_RE = /^[a-zA-Z .'-]+$/;
const STATE_RE = /^[A-Z]{2}$/;
const FOCUSES = ["homebuyer", "investor", "flipper"] as const;
const MAX_BUDGET = 5e8;
const MAX_NOTES = 200;

function sanitizePrefs(raw: unknown): ConciergePrefs | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const p = raw as {
    market?: unknown;
    budgetMax?: unknown;
    focus?: unknown;
    notes?: unknown;
    criteria?: unknown;
  };
  const prefs: ConciergePrefs = {};

  if (p.market && typeof p.market === "object" && !Array.isArray(p.market)) {
    const m = p.market as { city?: unknown; state?: unknown };
    const city = clean(m.city).slice(0, 40);
    const state = clean(m.state).toUpperCase();
    if (city && CITY_RE.test(city) && STATE_RE.test(state)) {
      prefs.market = { city, state };
    }
  }

  const budget = Number(p.budgetMax);
  if (Number.isFinite(budget) && budget > 0 && budget <= MAX_BUDGET) {
    prefs.budgetMax = Math.round(budget);
  }

  if (typeof p.focus === "string" && (FOCUSES as readonly string[]).includes(p.focus)) {
    prefs.focus = p.focus as ConciergePrefs["focus"];
  }

  const notes = clean(p.notes).slice(0, MAX_NOTES);
  if (notes) prefs.notes = notes;

  if (p.criteria && typeof p.criteria === "object" && !Array.isArray(p.criteria)) {
    const c = p.criteria as { minCapRatePct?: unknown; minCashFlow?: unknown; minScore?: unknown };
    const crit: NonNullable<ConciergePrefs["criteria"]> = {};
    const cap = Number(c.minCapRatePct);
    if (Number.isFinite(cap) && cap > 0 && cap <= 30) crit.minCapRatePct = cap;
    const cf = Number(c.minCashFlow);
    if (Number.isFinite(cf) && cf >= -1e5 && cf <= 1e6) crit.minCashFlow = Math.round(cf);
    const sc = Number(c.minScore);
    if (Number.isFinite(sc) && sc >= 0 && sc <= 100) crit.minScore = Math.round(sc);
    if (Object.keys(crit).length > 0) prefs.criteria = crit;
  }

  return Object.keys(prefs).length > 0 ? prefs : null;
}

/* ── memory sanitization (on-device persistent facts sent by the client) ── */

const MAX_MEMORY_ITEMS = 30;
const MAX_FACT_LEN = 160;

/** Coerce the client's memory payload into a clean string[] (each ≤160 chars, ≤30 items, de-duped). */
function sanitizeMemory(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const fact = clean(item).slice(0, MAX_FACT_LEN).trim();
    const key = fact.toLowerCase();
    if (fact && !seen.has(key)) {
      seen.add(key);
      out.push(fact);
    }
    if (out.length >= MAX_MEMORY_ITEMS) break;
  }
  return out;
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: {
    messages?: unknown;
    propertyId?: unknown;
    mode?: unknown;
    prefs?: unknown;
    memory?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const messages: ChatMessage[] = rawMessages
    .slice(-MAX_MESSAGES)
    .map((m: { role?: unknown; content?: unknown }) => ({
      role: m?.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: clean(m?.content),
    }))
    .filter((m) => m.content.length > 0);
  if (messages.length === 0) {
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }

  const mode: ConciergeMode = body.mode === "guide" ? "guide" : "pro";
  const propertyId = clean(body.propertyId).slice(0, 120);
  const prefs = sanitizePrefs(body.prefs);
  const memory = sanitizeMemory(body.memory);

  let property = null;
  if (propertyId) {
    try {
      property = await getProvider().get(propertyId);
    } catch (e) {
      if (e instanceof RentCastCapError) {
        return NextResponse.json({
          reply: `The RentCast monthly lookup cap is reached (${e.used}/${e.cap}), so I can't pull this property's data right now.`,
          toolResults: [],
          demo: !hasClaudeKey(),
        });
      }
      property = null;
    }
  }

  try {
    const result = await runConcierge(messages, property, mode, prefs, memory);
    return NextResponse.json(
      { ...result, live: hasClaudeKey() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof ClaudeCapError) {
      const usage = await getClaudeUsage();
      return NextResponse.json({
        reply: `My monthly Claude budget is used up (${usage.used}/${usage.cap} calls). The cap guard has stopped further model calls until next month — dashboards and calculators still work.`,
        toolResults: [],
        demo: false,
        capReached: true,
      });
    }
    console.error("[concierge]", e);
    return NextResponse.json(
      { reply: "Something went wrong coordinating the team — try again.", toolResults: [], demo: !hasClaudeKey() },
      { status: 200 },
    );
  }
}
