import { NextResponse } from "next/server";
import { getProvider } from "@/lib/providers";
import { getEnrichment } from "@/lib/providers/enrichment";
import { RentCastCapError } from "@/lib/providers/rentcast-guard";

/**
 * GET /api/enrichment?id=<propertyId> — live location & environment bundle
 * (free government + open data). Fetched client-side so it never slows the
 * property page's server render. Per-IP rate limited; the bundle itself is
 * cached 12h in the enrichment layer.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 30;
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [k, times] of hits) if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  }
  return recent.length > MAX_REQ_PER_WINDOW;
}

export async function GET(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const id = (new URL(request.url).searchParams.get("id") ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, 120)
    .trim();
  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  let property = null;
  try {
    property = await getProvider().get(id);
  } catch (e) {
    if (e instanceof RentCastCapError) return NextResponse.json({ enrichment: null });
    property = null;
  }
  if (!property) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const enrichment = await getEnrichment(property.geo);
  return NextResponse.json({ enrichment }, { headers: { "Cache-Control": "no-store" } });
}
