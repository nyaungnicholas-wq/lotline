import { NextResponse } from "next/server";
import { analyzeDocument } from "@/lib/ai/counsel";
import { ClaudeCapError } from "@/lib/ai/claude-guard";
import { createRateLimiter, clientIp } from "@/lib/rate-limit";

/**
 * POST /api/counsel — Document Intelligence ("Counsel").
 * Body: { text: string } — pasted inspection report / disclosure / HOA doc.
 * Returns { report } (CounselReport). Input is control-char-stripped and capped
 * at 12k chars; the cost-cap surfaces as { error: "cap" } 503.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 10; // document reads are LLM calls — keep them cheap
const MAX_CHARS = 12_000;
const isRateLimited = createRateLimiter({ windowMs: WINDOW_MS, max: MAX_REQ_PER_WINDOW });

export async function POST(request: Request) {
  if (isRateLimited(clientIp(request), Date.now())) {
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
