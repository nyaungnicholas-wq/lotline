import { MapPin } from "lucide-react";
import type { Comp, Property } from "@/lib/types";
import { currency, longDate, number, perSqft, signedCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";
import { SourcePopover } from "@/components/ui/SourcePopover";
import { sourceForField, computedSource, compInputs } from "@/lib/analysis/provenance";
import { compConfidence } from "@/lib/analysis/confidence";

function similarityTone(similarity: number): string {
  if (similarity >= 85) return "text-gain";
  if (similarity >= 70) return "text-teal-300";
  return "text-warn";
}

/** Comparable-sales table — one row per comp, with adjustment chips. Every
 * comp's match % and adjusted price is tap-to-source: it shows where the comp
 * set came from, a per-comp confidence bucket, and the exact adjustment inputs
 * — so a labelled-but-wrong comp can be audited, not taken on faith. */
export function CompsTable({ comps, property }: { comps: Comp[]; property: Property }) {
  const compsSource =
    sourceForField(property, "comps") ?? computedSource("Derived comparable set");
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-sm">
        <caption className="sr-only">
          Comparable sales used to value the subject property, ranked by similarity.
        </caption>
        <thead>
          <tr className="border-b border-white/10 text-left text-xs uppercase tracking-wider text-faint">
            <th scope="col" className="py-3 pr-4 font-medium">Comparable</th>
            <th scope="col" className="px-4 py-3 font-medium">Sold</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Beds / Baths</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Sqft</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">$/sqft</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Sold price</th>
            <th scope="col" className="px-4 py-3 font-medium">Adjustments</th>
            <th scope="col" className="px-4 py-3 text-right font-medium">Adjusted</th>
            <th scope="col" className="py-3 pl-4 text-right font-medium">Match</th>
          </tr>
        </thead>
        <tbody>
          {comps.map((comp) => (
            <tr
              key={comp.id}
              className="border-b border-white/[0.06] align-top transition-colors hover:bg-white/[0.025]"
            >
              <td className="py-4 pr-4">
                <div className="font-medium text-paper">{comp.address.line1}</div>
                <div className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                  <MapPin className="h-3 w-3 text-faint" aria-hidden />
                  {comp.address.city}, {comp.address.state} · {comp.distanceMi.toFixed(1)} mi away
                </div>
              </td>
              <td className="px-4 py-4 whitespace-nowrap text-muted">{comp.soldDate ? longDate(comp.soldDate) : "—"}</td>
              <td className="px-4 py-4 text-right tnum text-muted">
                {comp.beds} / {comp.baths}
              </td>
              <td className="px-4 py-4 text-right tnum text-muted">{number(comp.sqft)}</td>
              <td className="px-4 py-4 text-right tnum text-paper">{perSqft(comp.pricePerSqft)}</td>
              <td className="px-4 py-4 text-right tnum text-paper">{currency(comp.soldPrice)}</td>
              <td className="px-4 py-4">
                {comp.adjustments.length === 0 ? (
                  <span className="text-xs text-faint">—</span>
                ) : (
                  <div className="flex max-w-[16rem] flex-wrap gap-1.5">
                    {comp.adjustments.map((adj, i) => (
                      <span
                        key={`${comp.id}-adj-${i}`}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium tnum",
                          adj.amount >= 0
                            ? "border-gain/25 bg-gain/10 text-gain"
                            : "border-risk/25 bg-risk/10 text-risk",
                        )}
                        title={`${adj.label}: ${signedCurrency(adj.amount)}`}
                      >
                        {adj.label}
                        <span className="opacity-80">{signedCurrency(adj.amount)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </td>
              <td className="px-4 py-4 text-right">
                <SourcePopover
                  label={`Adjusted price · ${comp.address.line1}`}
                  source={compsSource}
                  confidence={compConfidence(comp)}
                  inputs={compInputs(comp)}
                  className="justify-end font-semibold tnum text-teal-300"
                >
                  {currency(comp.adjustedPrice)}
                </SourcePopover>
              </td>
              <td className="py-4 pl-4 text-right">
                <SourcePopover
                  label={`Comp match · ${comp.address.line1}`}
                  source={compsSource}
                  confidence={compConfidence(comp)}
                  inputs={compInputs(comp)}
                  className="justify-end"
                >
                  <span className={cn("font-mono text-sm font-semibold tnum", similarityTone(comp.similarity))}>
                    {comp.similarity}%
                  </span>
                </SourcePopover>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
