import { NextResponse } from "next/server";
import { getProvider } from "@/lib/providers";
import {
  composeBrief,
  generateRender,
  studioProviderConfigured,
  STUDIO_STYLES,
} from "@/lib/ai/studio";
import { REMODEL_SCOPES } from "@/lib/analysis/remodel";
import { RentCastCapError } from "@/lib/providers/rentcast-guard";

/**
 * POST /api/studio — compose a staging/renovation render brief and, when an
 * image provider is configured, generate the render.
 * Body: { propertyId, mode: "staging"|"renovation", style, scopeIds?, photoIndex? }
 * Returns { imageUrl, providerConfigured } (live render) or
 *         { brief, configured: false, providerConfigured } (brief-only —
 *         no key, or the provider call failed; NEVER a fabricated image).
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 10; // image generation is the expensive path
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

const VALID_SCOPE_IDS = new Set(REMODEL_SCOPES.map((s) => s.id));

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: {
    propertyId?: unknown;
    mode?: unknown;
    style?: unknown;
    scopeIds?: unknown;
    photoIndex?: unknown;
  };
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

  const mode = body.mode === "staging" || body.mode === "renovation" ? body.mode : null;
  if (!mode) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const style = typeof body.style === "string" && STUDIO_STYLES.includes(body.style) ? body.style : null;
  if (!style) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  // scopeIds: optional; when present must be an array of known scope ids.
  let scopeIds: string[] | undefined;
  if (body.scopeIds !== undefined) {
    if (!Array.isArray(body.scopeIds)) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    scopeIds = [
      ...new Set(
        body.scopeIds.filter((s): s is string => typeof s === "string" && VALID_SCOPE_IDS.has(s)),
      ),
    ];
  }

  // photoIndex: optional; which listing photo to render from (default 0).
  let photoIndex = 0;
  if (body.photoIndex !== undefined) {
    const n = Number(body.photoIndex);
    if (Number.isInteger(n) && n >= 0 && n < 50) photoIndex = n;
  }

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
    const brief = composeBrief({ property, mode, style, scopeIds });
    const photos = property.photos ?? [];
    const photo = photos[photoIndex < photos.length ? photoIndex : 0];
    if (photo) brief.basePhoto = photo; // honor the user's base-photo pick
    const result = await generateRender(brief, photo);
    return NextResponse.json(
      { ...result, providerConfigured: studioProviderConfigured() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[studio]", e);
    return NextResponse.json({ error: "studio_failed" }, { status: 500 });
  }
}
