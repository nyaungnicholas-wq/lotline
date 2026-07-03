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
 * POST /api/concierge/stream — one Concierge turn, delivered as Server-Sent
 * Events so the reply *types out* word-by-word in the UI.
 *
 * IMPORTANT — this is POST-THEN-STREAM, not true token streaming. We run the
 * full concierge turn first (so every server-side tool resolves and we hold the
 * complete, honest result), THEN we chunk the finished reply text into small
 * word groups and emit them as SSE `data:` events on a timer to create a typing
 * effect. It is a deliberately simple, honest first version — no tokens are
 * invented mid-flight, and the cards/memory attach exactly as they do on the
 * non-streaming route. A future version could swap in real token streaming from
 * the model without changing the client's SSE contract.
 *
 * SSE frames emitted (each `data:` line is JSON):
 *   { "type": "chunk", "text": "…" }   repeated — append to the in-progress turn
 *   { "type": "done",  "result": { reply, toolResults, demo, remembered, … } }
 *   { "type": "error", "error": "…" }  (rare — sent in-band before closing)
 *
 * Body validation (messages / propertyId / mode / prefs / memory) and the
 * per-IP rate limit mirror the non-streaming /api/concierge route exactly.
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

/* ── prefs sanitization (never trust the client payload) — mirrors /api/concierge ── */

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

/* ── SSE helpers ── */

const encoder = new TextEncoder();

/** Format one JSON payload as an SSE `data:` frame (double-newline terminated). */
function sse(payload: unknown): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`);
}

/**
 * Split a finished reply into small word-groups for the typing effect. We keep
 * the trailing whitespace on each chunk so the client can append verbatim and
 * reproduce the reply exactly (including newlines the demo brain emits).
 */
function chunkReply(text: string): string[] {
  if (!text) return [];
  // Split on whitespace boundaries, KEEPING the separators, so re-joining the
  // chunks is a lossless reconstruction of the original text.
  const tokens = text.match(/\S+\s*/g);
  if (!tokens) return [text];
  const chunks: string[] = [];
  const WORDS_PER_CHUNK = 2; // small groups → visible typing without being sluggish
  for (let i = 0; i < tokens.length; i += WORDS_PER_CHUNK) {
    chunks.push(tokens.slice(i, i + WORDS_PER_CHUNK).join(""));
  }
  return chunks;
}

const CHUNK_DELAY_MS = 28; // per-chunk cadence of the typing effect

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return Response.json({ error: "rate_limited" }, { status: 429 });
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
    return Response.json({ error: "bad_request" }, { status: 400 });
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
    return Response.json({ error: "empty" }, { status: 400 });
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
        // Deliver the cap notice as a normal (single-shot) streamed turn so the
        // client's SSE reader handles it with no special-casing.
        return streamResult({
          reply: `The RentCast monthly lookup cap is reached (${e.used}/${e.cap}), so I can't pull this property's data right now.`,
          toolResults: [],
          demo: !hasClaudeKey(),
          remembered: [],
        });
      }
      property = null;
    }
  }

  // POST-THEN-STREAM: run the whole turn first (tools resolve server-side), then
  // stream the finished text out in chunks below.
  try {
    const result = await runConcierge(messages, property, mode, prefs, memory);
    return streamResult({ ...result, live: hasClaudeKey() });
  } catch (e) {
    if (e instanceof ClaudeCapError) {
      const usage = await getClaudeUsage();
      return streamResult({
        reply: `My monthly Claude budget is used up (${usage.used}/${usage.cap} calls). The cap guard has stopped further model calls until next month — dashboards and calculators still work.`,
        toolResults: [],
        demo: false,
        capReached: true,
        remembered: [],
      });
    }
    console.error("[concierge/stream]", e);
    return streamResult({
      reply: "Something went wrong coordinating the team — try again.",
      toolResults: [],
      demo: !hasClaudeKey(),
      remembered: [],
    });
  }
}

/**
 * Wrap a finished concierge result in an SSE ReadableStream: emit the reply text
 * in small word chunks (typing effect), then a final `done` event carrying the
 * full JSON result (reply, toolResults, demo, remembered, …) so the client can
 * attach cards and persist remembered facts.
 */
function streamResult(result: {
  reply: string;
  toolResults?: unknown;
  demo?: boolean;
  remembered?: string[];
  [k: string]: unknown;
}): Response {
  const reply = typeof result.reply === "string" ? result.reply : "";
  const chunks = chunkReply(reply);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const text of chunks) {
          controller.enqueue(sse({ type: "chunk", text }));
          if (CHUNK_DELAY_MS > 0) {
            await new Promise((r) => setTimeout(r, CHUNK_DELAY_MS));
          }
        }
        // Final event: the complete result. The client trusts `result.reply` as
        // the source of truth for the finished text (chunks were only the typing
        // effect) and reads toolResults / remembered from here.
        controller.enqueue(sse({ type: "done", result }));
      } catch (err) {
        console.error("[concierge/stream] enqueue", err);
        controller.enqueue(sse({ type: "error", error: "stream_failed" }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
    },
  });
}
