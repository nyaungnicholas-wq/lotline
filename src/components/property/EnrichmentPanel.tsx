"use client";

import { useEffect, useState } from "react";
import {
  Globe2,
  Mountain,
  Activity,
  Wind,
  ShoppingCart,
  Trees,
  GraduationCap,
  Utensils,
  Bus,
  Footprints,
  Loader2,
} from "lucide-react";
import type { Enrichment } from "@/lib/providers/enrichment";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { number } from "@/lib/format";

/**
 * Live location & environment — free government + open data (USGS, FCC,
 * Open-Meteo, OpenStreetMap). Fetched client-side on mount so it never blocks
 * the page's server render; the bundle is cached 12h server-side.
 */

function aqiTone(aqi: number | null): { tone: "gain" | "warn" | "risk"; label: string } {
  if (aqi === null) return { tone: "warn", label: "—" };
  if (aqi <= 50) return { tone: "gain", label: "Good" };
  if (aqi <= 100) return { tone: "warn", label: "Moderate" };
  return { tone: "risk", label: "Unhealthy" };
}

function walkTone(score: number): { tone: "gain" | "warn" | "risk"; label: string } {
  if (score >= 70) return { tone: "gain", label: "Very walkable" };
  if (score >= 40) return { tone: "warn", label: "Somewhat walkable" };
  return { tone: "risk", label: "Car-dependent" };
}

function Metric({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-teal-300">
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-xs uppercase tracking-wider text-faint">{label}</div>
        <div className="mt-0.5 font-semibold tnum text-paper">{value}</div>
        {hint && <div className="text-xs text-muted">{hint}</div>}
      </div>
    </div>
  );
}

export function EnrichmentPanel({ propertyId }: { propertyId: string }) {
  const [data, setData] = useState<Enrichment | null>(null);
  const [state, setState] = useState<"loading" | "done" | "empty">("loading");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`/api/enrichment?id=${encodeURIComponent(propertyId)}`);
        const json = (await res.json()) as { enrichment?: Enrichment | null };
        if (!alive) return;
        if (json.enrichment && json.enrichment.sources.length > 0) {
          setData(json.enrichment);
          setState("done");
        } else {
          setState("empty");
        }
      } catch {
        if (alive) setState("empty");
      }
    })();
    return () => {
      alive = false;
    };
  }, [propertyId]);

  if (state === "empty") return null;

  const aq = data?.airQuality ? aqiTone(data.airQuality.usAqi) : null;

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Globe2 className="h-4 w-4" aria-hidden />}
        title="Location & environment"
        subtitle="Live from free government & open data"
      />

      {state === "loading" ? (
        <div className="mt-5 flex items-center gap-2 text-sm text-faint">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Pulling live data from USGS, FCC, Open-Meteo, OpenStreetMap…
        </div>
      ) : (
        data && (
          <>
            <div className="mt-5 grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-3">
              {data.walkability !== undefined && (() => {
                const w = walkTone(data.walkability);
                return (
                  <Metric
                    icon={<Footprints className="h-4 w-4" aria-hidden />}
                    label="Walkability (computed from nearby amenities)"
                    value={
                      <span className="inline-flex items-center gap-2">
                        {data.walkability}/100 <Badge tone={w.tone}>{w.label}</Badge>
                      </span>
                    }
                    hint="weighted from OSM grocery, transit, parks & dining — not Walk Score®"
                  />
                );
              })()}
              {data.airQuality && aq && (
                <Metric
                  icon={<Wind className="h-4 w-4" aria-hidden />}
                  label="Air quality"
                  value={
                    <span className="inline-flex items-center gap-2">
                      {data.airQuality.usAqi ?? "—"} <Badge tone={aq.tone}>{aq.label}</Badge>
                    </span>
                  }
                  hint={data.airQuality.pm25 !== null ? `PM2.5 ${data.airQuality.pm25} µg/m³` : undefined}
                />
              )}
              {data.seismic && (
                <Metric
                  icon={<Activity className="h-4 w-4" aria-hidden />}
                  label="Seismic (100km, 1yr)"
                  value={`${number(data.seismic.quakes1yr)} quakes`}
                  hint={data.seismic.largestMag !== null ? `largest M${data.seismic.largestMag}` : "M3.0+"}
                />
              )}
              {data.elevationFt !== undefined && (
                <Metric
                  icon={<Mountain className="h-4 w-4" aria-hidden />}
                  label="Elevation"
                  value={`${number(data.elevationFt)} ft`}
                />
              )}
            </div>

            {data.amenities && (
              <div className="mt-6">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-faint">
                  What&apos;s walkable nearby
                </h4>
                <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
                  <Metric icon={<ShoppingCart className="h-4 w-4" aria-hidden />} label="Grocery" value={data.amenities.supermarkets} hint="within ~0.75 mi" />
                  <Metric icon={<Trees className="h-4 w-4" aria-hidden />} label="Parks" value={data.amenities.parks} hint="within ~0.75 mi" />
                  <Metric icon={<GraduationCap className="h-4 w-4" aria-hidden />} label="Schools nearby" value={data.amenities.schools} hint="count within ~0.9 mi — not ratings" />
                  <Metric icon={<Utensils className="h-4 w-4" aria-hidden />} label="Restaurants" value={data.amenities.restaurants} hint="within ~0.6 mi" />
                  <Metric icon={<Bus className="h-4 w-4" aria-hidden />} label="Bus stops" value={data.amenities.busStops} hint="within ~0.5 mi" />
                  {data.neighborhood && (
                    <Metric icon={<Globe2 className="h-4 w-4" aria-hidden />} label="Neighborhood" value={data.neighborhood} />
                  )}
                </div>
              </div>
            )}

            <p className="mt-5 text-xs leading-relaxed text-faint">
              Sources: {data.sources.join(" · ")}. Free public data, fetched live and cached 12h —
              nothing scraped from commercial listing sites.
            </p>
          </>
        )
      )}
    </Card>
  );
}
