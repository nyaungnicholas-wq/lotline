import { MapPin } from "lucide-react";
import { hashString } from "@/lib/prng";
import { cn } from "@/lib/cn";
import type { GeoPoint } from "@/lib/types";

interface Pin {
  geo: GeoPoint;
  label?: string;
  subject?: boolean;
  /**
   * Optional price for this pin (e.g. a comp's sold/adjusted price). When
   * `heatmap` is on and enough pins carry a price, each comp is colored on a
   * green→amber→red scale by its price relative to the subject. Purely
   * presentational — no new data source; callers opt in by passing this.
   */
  price?: number;
}

/** green → amber → red stops for the value scale (cheaper → pricier). */
const HEAT_STOPS = [
  { h: 152, s: 62, l: 45 }, // green  — cheaper than subject
  { h: 45, s: 92, l: 52 }, // amber  — near subject
  { h: 4, s: 82, l: 55 }, // red    — pricier than subject
] as const;

/** Interpolate the green→amber→red scale. t in [0,1]; returns an hsl() string. */
function heatColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const seg = clamped <= 0.5 ? 0 : 1;
  const local = clamped <= 0.5 ? clamped / 0.5 : (clamped - 0.5) / 0.5;
  const a = HEAT_STOPS[seg];
  const b = HEAT_STOPS[seg + 1];
  const h = Math.round(a.h + (b.h - a.h) * local);
  const s = Math.round(a.s + (b.s - a.s) * local);
  const l = Math.round(a.l + (b.l - a.l) * local);
  return `hsl(${h} ${s}% ${l}%)`;
}

/** Short money label for the legend, e.g. 1_250_000 → "$1.25M". */
function shortMoney(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${Math.round(n)}`;
}

/**
 * Stylized vector "map" — a designed location graphic, not a real map tile.
 * (With NEXT_PUBLIC_GOOGLE_MAPS_API_KEY you'd swap this for the Maps JS API.)
 * Honest caption included.
 *
 * With `heatmap`, comp pins are tinted (and softly glow) on a green→amber→red
 * scale by price relative to the subject — cheaper is greener, pricier is
 * redder. It no-ops gracefully when no pin carries a `price`.
 */
export function MapView({
  center,
  pins = [],
  seed = "map",
  neighborhood,
  className,
  height = "h-full",
  heatmap = false,
}: {
  center: GeoPoint;
  pins?: Pin[];
  seed?: string;
  neighborhood?: string;
  className?: string;
  height?: string;
  /** Color comp pins by price relative to the subject. Off by default. */
  heatmap?: boolean;
}) {
  const h = hashString(seed);
  // Deterministic faux street lines.
  const verticals = Array.from({ length: 6 }, (_, i) => 14 + i * 14 + ((hashString(`${seed}v${i}`) % 6) - 3));
  const horizontals = Array.from({ length: 5 }, (_, i) => 16 + i * 17 + ((hashString(`${seed}h${i}`) % 6) - 3));

  // Project pins to the 0–100 box relative to center (small jitter for demo).
  const projected = pins.map((p, i) => {
    const dx = (p.geo.lng - center.lng) * 900;
    const dy = (center.lat - p.geo.lat) * 900;
    const r = hashString(`${seed}p${i}`);
    return {
      ...p,
      x: Math.max(8, Math.min(92, 50 + dx + ((r % 8) - 4))),
      y: Math.max(10, Math.min(88, 50 + dy + (((r >> 3) % 8) - 4))),
    };
  });

  // ── Value-heatmap scaling (presentational; no new data) ──
  // Subject price anchors the mid (amber). Comps spread outward on a symmetric
  // scale bounded by the largest deviation from the subject, so the greenest
  // pin is the cheapest and the reddest is the priciest.
  const subjectPrice = pins.find((p) => p.subject && typeof p.price === "number")?.price;
  const compPrices = projected
    .filter((p) => !p.subject && typeof p.price === "number")
    .map((p) => p.price as number);
  const maxDev =
    typeof subjectPrice === "number" && compPrices.length > 0
      ? Math.max(...compPrices.map((v) => Math.abs(v - subjectPrice)), 1)
      : 0;
  // Active only when we actually have a subject price and priced comps.
  const heatActive = heatmap && typeof subjectPrice === "number" && maxDev > 0;

  /** Map a comp price to t in [0,1] on the green→amber→red scale. */
  const priceToT = (price: number): number => {
    if (typeof subjectPrice !== "number" || maxDev <= 0) return 0.5;
    return 0.5 + (price - subjectPrice) / (2 * maxDev);
  };

  return (
    <div
      role="img"
      aria-label={`Stylized map showing ${pins.length} ${pins.length === 1 ? "location" : "locations"}${neighborhood ? ` near ${neighborhood}` : ""}.${heatActive ? " Comparable pins are colored by price relative to the subject: green is cheaper, red is pricier." : ""} Decorative — exact positions are illustrative.`}
      className={cn("relative overflow-hidden rounded-2xl border border-white/10 bg-ink-850", height, className)}
    >
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <rect width="100" height="100" fill="#0c121b" />
        {/* parks / blocks */}
        <rect x="20" y="22" width="22" height="18" fill="#0f766e" opacity={0.1} rx="2" />
        <rect x="58" y="54" width="26" height="20" fill="#0ea5e9" opacity={0.08} rx="2" />
        <g stroke="#2a3646" strokeWidth="0.6">
          {verticals.map((x, i) => (
            <line key={`v${i}`} x1={x} y1="0" x2={x + (h % 5) - 2} y2="100" />
          ))}
          {horizontals.map((y, i) => (
            <line key={`h${i}`} x1="0" y1={y} x2="100" y2={y + (h % 4) - 2} />
          ))}
        </g>
        {/* a stylized main road */}
        <path d="M0 70 L40 64 L62 40 L100 30" stroke="#3a4a5e" strokeWidth="1.6" fill="none" />
      </svg>

      {/* Soft radial glow behind each priced comp, colored by value. */}
      {heatActive &&
        projected.map((p, i) =>
          !p.subject && typeof p.price === "number" ? (
            <div
              key={`glow${i}`}
              aria-hidden
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full blur-md"
              style={{
                left: `${p.x}%`,
                top: `${p.y}%`,
                height: "3.25rem",
                width: "3.25rem",
                background: `radial-gradient(circle, ${heatColor(priceToT(p.price))} 0%, transparent 70%)`,
                opacity: 0.4,
              }}
            />
          ) : null,
        )}

      {projected.map((p, i) => {
        const heatOn = heatActive && !p.subject && typeof p.price === "number";
        const color = heatOn ? heatColor(priceToT(p.price as number)) : undefined;
        return (
          <div
            key={i}
            className="absolute -translate-x-1/2 -translate-y-full"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
          >
            {p.subject ? (
              <span className="relative flex flex-col items-center">
                <span className="absolute -bottom-1 h-3 w-3 animate-ping rounded-full bg-teal-400/60" />
                <MapPin className="h-7 w-7 fill-teal-500/30 text-teal-300 drop-shadow" />
              </span>
            ) : heatOn ? (
              <span
                className="block h-2.5 w-2.5 rounded-full ring-2 ring-ink-900"
                style={{ backgroundColor: color, boxShadow: `0 0 6px 1px ${color}` }}
                title={
                  p.label
                    ? `${p.label} · ${shortMoney(p.price as number)}`
                    : shortMoney(p.price as number)
                }
              />
            ) : (
              <span className="block h-2.5 w-2.5 rounded-full bg-azure-400 ring-2 ring-ink-900" title={p.label} />
            )}
          </div>
        );
      })}

      <div className="absolute left-3 top-3 rounded-lg bg-ink-950/70 px-2.5 py-1 text-xs text-muted backdrop-blur">
        {neighborhood ? `${neighborhood} · ` : ""}stylized map
      </div>

      {/* Value-heatmap legend — only when the scale is actually active. */}
      {heatActive && (
        <div
          role="group"
          aria-label={`Value heatmap legend, cheaper than the subject on the left through pricier on the right${typeof subjectPrice === "number" ? `, subject at ${shortMoney(subjectPrice)}` : ""}.`}
          className="absolute bottom-3 left-3 right-3 flex items-center gap-2 rounded-lg bg-ink-950/70 px-2.5 py-1.5 text-[0.65rem] text-muted backdrop-blur sm:right-auto"
        >
          <span aria-hidden className="whitespace-nowrap">
            Cheaper
          </span>
          <span
            aria-hidden
            className="h-1.5 w-16 shrink-0 rounded-full sm:w-20"
            style={{
              background: `linear-gradient(to right, ${heatColor(0)}, ${heatColor(0.5)}, ${heatColor(1)})`,
            }}
          />
          <span aria-hidden className="whitespace-nowrap">
            Pricier
          </span>
          <span className="ml-auto whitespace-nowrap text-faint sm:ml-2">vs subject</span>
        </div>
      )}
    </div>
  );
}
