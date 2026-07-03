import { NextResponse } from "next/server";
import { analyzeDocument } from "@/lib/ai/counsel";
import { ClaudeCapError } from "@/lib/ai/claude-guard";

/**
 * POST /api/counsel — Document Intelligence ("Counsel").
 * Body: { text: string } — pasted inspection report / disclosure / HOA doc.
 * Returns { report } (CounselReport). Input is control-char-stripped and capped
 * at 12k chars; the cost-cap surfaces as { error: "cap" } 503.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 10; // document reads are LLM calls — keep them cheap
const MAX_CHARS = 12_000;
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

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: { text?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  // Strip control chars (same guard as the other AI routes) but keep the
  // newlines/tabs that give a pasted multi-line document its structure.
  const text = String(body.text ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .slice(0, MAX_CHARS)
    .trim();
  if (!text) return NextResponse.json({ error: "empty" }, { status: 400 });

  try {
    const report = await analyzeDocument(text);
    return NextResponse.json({ report }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ClaudeCapError) {
      return NextResponse.json({ error: "cap" }, { status: 503 });
    }
    console.error("[counsel]", e);
    return NextResponse.json({ error: "counsel_failed" }, { status: 500 });
  }
}
