import { streetViewImage } from "@/lib/providers/streetview";

/**
 * GET /api/streetview?address=... — proxies a Google Street View Static image so
 * the API key never reaches the client. Returns 404 when there's no key, no
 * imagery, the monthly cap is hit, or on error; the client then shows the art
 * cover. Spend is bounded in streetview.ts (metadata gate + monthly cap).
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 90; // one grid view of cards, generously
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

export async function GET(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) return new Response(null, { status: 429 });

  const { searchParams } = new URL(request.url);
  // Strip ASCII control characters only — keep spaces, commas, digits, letters.
  const address = (searchParams.get("address") ?? "")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .slice(0, 160)
    .trim();
  if (!address) return new Response(null, { status: 400 });

  const img = await streetViewImage(address);
  if (!img) return new Response(null, { status: 404 });

  return new Response(img.body, {
    status: 200,
    headers: {
      "Content-Type": img.contentType,
      // Browser/CDN cache 7 days — repeat views never re-bill.
      "Cache-Control": "public, max-age=604800, immutable",
    },
  });
}
