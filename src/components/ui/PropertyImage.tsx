import { hashString } from "@/lib/prng";
import { cn } from "@/lib/cn";

/**
 * Deterministic generative "cover" for a property. We do NOT use real photos —
 * these synthetic addresses have none — so this renders an intentional abstract
 * architectural artwork derived from the seed. Offline-safe and honest.
 */

const PALETTES: [string, string, string][] = [
  ["#0d3b3a", "#0f766e", "#0ea5e9"],
  ["#15303f", "#0e7490", "#22d3ee"],
  ["#1a2e4a", "#0369a1", "#38bdf8"],
  ["#173a34", "#0d9488", "#34d399"],
  ["#241f3a", "#4c1d95", "#0ea5e9"],
  ["#0c2a2e", "#115e59", "#5eead4"],
];

export function PropertyImage({
  seed,
  alt,
  className,
  rounded = "rounded-2xl",
  showSun = true,
}: {
  seed: string;
  alt: string;
  className?: string;
  rounded?: string;
  showSun?: boolean;
}) {
  const h = hashString(seed);
  const grainId = `grain-${h}`; // unique per instance so multiple images don't collide
  const palette = PALETTES[h % PALETTES.length];
  const angle = 110 + (h % 60);
  const skyline = ((h >> 3) % 3) + 2; // 2–4 buildings
  const buildings = Array.from({ length: 5 }, (_, i) => {
    const r = hashString(`${seed}-b${i}`);
    return {
      x: 6 + i * 19 + (r % 6),
      w: 11 + (r % 8),
      hgt: 22 + (r % 46),
    };
  }).slice(0, skyline + 1);

  return (
    <div
      role="img"
      aria-label={alt}
      className={cn("relative overflow-hidden", rounded, className)}
      style={{
        background: `linear-gradient(${angle}deg, ${palette[0]}, ${palette[1]} 60%, ${palette[2]})`,
      }}
    >
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 h-full w-full"
        aria-hidden
      >
        {showSun && (
          <circle cx={78} cy={26} r={9} fill="#ffffff" opacity={0.16} />
        )}
        <g opacity={0.22} fill="#ffffff">
          {buildings.map((b, i) => (
            <rect key={i} x={b.x} y={100 - b.hgt} width={b.w} height={b.hgt} rx={1.2} />
          ))}
        </g>
        {/* roofline accent */}
        <path
          d={`M0 ${100 - 14} L${22} ${100 - 30} L${44} ${100 - 18} L${72} ${100 - 36} L100 ${100 - 22} L100 100 L0 100 Z`}
          fill="#000000"
          opacity={0.18}
        />
        <rect x="0" y="0" width="100" height="100" fill={`url(#${grainId})`} opacity={0.05} />
        <defs>
          <pattern id={grainId} width="3" height="3" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.5" fill="#fff" />
          </pattern>
        </defs>
      </svg>
      <div className="absolute inset-0 bg-gradient-to-t from-ink-950/70 via-transparent to-transparent" />
    </div>
  );
}
