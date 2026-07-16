import { streetViewImage } from "@/lib/providers/streetview";
import { createRateLimiter, clientIp } from "@/lib/rate-limit";

/**
 * GET /api/streetview?address=... — proxies a Google Street View Static image so
 * the API key never reaches the client. Returns 404 when there's no key, no
 * imagery, the monthly cap is hit, or on error; the client then shows the art
 * cover. Spend is bounded in streetview.ts (metadata gate + monthly cap).
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 90; // one grid view of cards, generously
const isRateLimited = createRateLimiter({ windowMs: WINDOW_MS, max: MAX_REQ_PER_WINDOW });

export async function GET(request: Request) {
  if (isRateLimited(clientIp(request), Date.now())) return new Response(null, { status: 429 });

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
