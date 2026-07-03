import { Landmark } from "lucide-react";
import type { FloodZone, ZctaProfile } from "@/lib/providers/gov-data";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { currency, number } from "@/lib/format";

/**
 * Free-government-data card (DATA_STRATEGY.md §4): FEMA flood zone + U.S.
 * Census ACS ZIP profile. Server component — data is fetched (and file-cached)
 * upstream in getPublicData; a failed source simply omits its rows.
 */

function sentenceCase(s: string): string {
  const lower = s.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function floodTone(flood: FloodZone): { tone: "gain" | "warn" | "risk"; label: string } {
  const zone = flood.zone.toUpperCase();
  if (zone === "X" || zone === "C" || flood.subtype?.toUpperCase() === "AREA OF MINIMAL FLOOD HAZARD") {
    return { tone: "gain", label: "Minimal hazard" };
  }
  if (zone.startsWith("A") || zone.startsWith("V")) {
    return { tone: "risk", label: "High risk" };
  }
  return { tone: "warn", label: "Moderate / other" };
}

export function PublicDataCard({
  flood,
  census,
  censusEnabled,
}: {
  flood: FloodZone | null;
  census: ZctaProfile | null;
  censusEnabled: boolean;
}) {
  // Both sources returned nothing and the census key IS configured — there's
  // nothing to show and nothing actionable to hint at, so render nothing.
  if (flood === null && census === null && censusEnabled) return null;

  const badge = flood ? floodTone(flood) : null;

  const censusRows = census
    ? ([
        { label: "Median household income", value: census.medianHouseholdIncome, fmt: currency },
        { label: "Population", value: census.population, fmt: number },
        { label: "Median home value", value: census.medianHomeValue, fmt: currency },
        {
          label: "Median gross rent",
          value: census.medianGrossRent,
          fmt: (n: number) => `${currency(n)}/mo`,
        },
      ] as const).filter((r) => r.value !== null)
    : [];

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Landmark className="h-4 w-4" aria-hidden />}
        title="Public data"
        subtitle="Free government sources — FEMA & U.S. Census"
      />

      {flood && badge && (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wider text-faint">FEMA flood zone</div>
              <div className="mt-1 font-medium text-paper">Zone {flood.zone}</div>
              {flood.subtype && (
                <div className="mt-0.5 text-sm text-muted">{sentenceCase(flood.subtype)}</div>
              )}
            </div>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </div>
          <div className="mt-3">
            <Badge tone="teal">FEMA NFHL · live</Badge>
          </div>
        </div>
      )}

      {census && censusRows.length > 0 && (
        <div className={flood ? "mt-5 border-t border-white/8 pt-5" : "mt-5"}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            {censusRows.map((row) => (
              <div key={row.label}>
                <dt className="text-xs uppercase tracking-wider text-faint">{row.label}</dt>
                <dd className="mt-1 font-medium tnum text-paper">
                  {row.fmt(row.value as number)}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3">
            <Badge tone="teal">U.S. Census ACS 2023 · live</Badge>
          </div>
        </div>
      )}

      {!censusEnabled && (
        <p className={flood ? "mt-5 border-t border-white/8 pt-4 text-xs leading-relaxed text-faint" : "mt-5 text-xs leading-relaxed text-faint"}>
          Add a free CENSUS_API_KEY (api.census.gov) to show income, population, and value stats
          for this ZIP.
        </p>
      )}
    </Card>
  );
}
