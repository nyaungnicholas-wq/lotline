import { NextResponse } from "next/server";
import { getProvider } from "@/lib/providers";
import { runInspector } from "@/lib/ai/specialists";
import { ClaudeCapError, getClaudeUsage, llmProviderLabel } from "@/lib/ai/claude-guard";
import { RentCastCapError } from "@/lib/providers/rentcast-guard";
import { createRateLimiter, clientIp } from "@/lib/rate-limit";

/**
 * POST /api/inspector — run the Inspector on a property.
 * Body: { propertyId: string }
 * Returns the InspectionReport + remodel projection; the client feeds the
 * recommended scopes into the remodel estimator.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 10; // vision calls are the expensive ones
const isRateLimited = createRateLimiter({ windowMs: WINDOW_MS, max: MAX_REQ_PER_WINDOW });

export async function POST(request: Request) {
  if (isRateLimited(clientIp(request), Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: { propertyId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const propertyId = String(body.propertyId ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 120)
    .trim();
  if (!propertyId) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  let property = null;
  try {
    property = await getProvider().get(propertyId);
  } catch (e) {
    if (e instanceof RentCastCapError) {
      return NextResponse.json({ error: "rentcast_cap" }, { status: 503 });
    }
  }
  if (!property) return NextResponse.json({ error: "not_found" }, { status: 404 });

  try {
    const report = await runInspector(property);
    // Surface the ACTIVE model's honest label so the panel can say exactly what
    // produced the read ("NVIDIA vision" / "Claude vision"), not just "vision".
    return NextResponse.json(
      { report, modelLabel: llmProviderLabel() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof ClaudeCapError) {
      const usage = await getClaudeUsage();
      return NextResponse.json(
        { error: "claude_cap", used: usage.used, cap: usage.cap },
        { status: 503 },
      );
    }
    console.error("[inspector]", e);
    return NextResponse.json({ error: "inspector_failed" }, { status: 500 });
  }
}
