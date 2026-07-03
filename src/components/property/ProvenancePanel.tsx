import { Database, Landmark, Info } from "lucide-react";
import type { Property } from "@/lib/types";
import { cn } from "@/lib/cn";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { currency, longDate } from "@/lib/format";
import { toneForSource, FIELD_LABELS, FIELD_ORDER } from "@/lib/analysis/provenance";

/**
 * Per-field source attribution (DATA_STRATEGY.md §6): show WHERE each number
 * came from — honest, and a real feature. Rendered from the provenance map the
 * resolver records at merge time. The tone/label maps live in
 * src/lib/analysis/provenance.ts so the inline <SourcePopover>s agree with this
 * summary panel.
 */

export function ProvenancePanel({ property }: { property: Property }) {
  const prov = property.provenance;
  if (!prov) return null;
  const rows = FIELD_ORDER.filter((f) => prov[f]).map((f) => ({ field: f, src: prov[f] }));
  if (rows.length === 0) return null;

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Database className="h-4 w-4" aria-hidden />}
        title="Where this data comes from"
        subtitle="Per-field source attribution from the merge layer"
      />
      <ul className="mt-5 space-y-2.5">
        {rows.map(({ field, src }) => (
          <li key={field} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted">{FIELD_LABELS[field] ?? field}</span>
            <Badge tone={toneForSource(src.source)}>{src.label}</Badge>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-faint">
        Lotline merges MLS, public records, valuation, and agent-direct feeds per field — the
        freshest authoritative source wins, and every figure keeps its receipt.
      </p>
    </Card>
  );
}

/** Channel banner for MLS / agent-direct records (replaces the demo banner). */
export function SourceNotice({
  source,
  label,
  className,
}: {
  source: "mls" | "agent_direct";
  label?: string;
  className?: string;
}) {
  const mls = source === "mls";
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
        mls
          ? "border-azure-500/25 bg-azure-500/[0.07] text-azure-300"
          : "border-gold/25 bg-gold/[0.07] text-gold",
        className,
      )}
      role="note"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p className="leading-relaxed">
        {mls ? (
          <>
            <span className="font-semibold">MLS listing.</span> Served by the RESO Web API adapter
            {label ? <> ({label})</> : null}. With the built-in demo credentials this is
            SimplyRETS&apos;s sample dataset — fictional listings over the real MLS pipeline.
          </>
        ) : (
          <>
            <span className="font-semibold">Agent-direct listing.</span> Submitted first-party
            through the Lotline Agent Portal{label ? <> ({label})</> : null} and approved by
            moderation. Fields the agent didn&apos;t assert stay blank rather than guessed.
          </>
        )}
      </p>
    </div>
  );
}

/** Ownership / parcel card from the public-records channel. */
export function RecordsCard({ property }: { property: Property }) {
  const { owner, apn, zoning, lastDeed, countyAssessment: roll } = property;
  if (!owner && !apn && !zoning && !lastDeed && !roll) return null;
  const srcLabel =
    property.provenance?.owner?.label ??
    property.provenance?.apn?.label ??
    property.provenance?.countyAssessment?.label;
  const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Landmark className="h-4 w-4" aria-hidden />}
        title="Ownership & records"
        subtitle={srcLabel}
      />
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
        {owner && (
          <>
            <div>
              <dt className="text-xs uppercase tracking-wider text-faint">Owner</dt>
              <dd className="mt-1 font-medium text-paper">{owner.name}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-faint">Occupancy</dt>
              <dd className="mt-1 text-paper">
                {owner.occupancy === "absentee" ? "Absentee owner" : "Owner-occupied"}
              </dd>
            </div>
          </>
        )}
        {apn && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-faint">APN</dt>
            <dd className="mt-1 font-mono text-paper">{apn}</dd>
          </div>
        )}
        {zoning && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-faint">Zoning</dt>
            <dd className="mt-1 text-paper">{zoning}</dd>
          </div>
        )}
        {lastDeed && (
          <div className="col-span-2">
            <dt className="text-xs uppercase tracking-wider text-faint">Last recorded deed</dt>
            <dd className="mt-1 text-paper">
              {lastDeed.type} · {longDate(lastDeed.date)}
              {lastDeed.price ? ` · ${currency(lastDeed.price)}` : ""}
            </dd>
          </div>
        )}
        {roll?.land !== undefined && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-faint">
              Assessed land{roll.year ? ` (${roll.year})` : ""}
            </dt>
            <dd className="mt-1 font-medium text-paper tnum">{currency(roll.land)}</dd>
          </div>
        )}
        {roll?.improvements !== undefined && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-faint">
              Assessed improvements{roll.year ? ` (${roll.year})` : ""}
            </dt>
            <dd className="mt-1 font-medium text-paper tnum">{currency(roll.improvements)}</dd>
          </div>
        )}
        {roll?.taxStatus && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-faint">Tax status</dt>
            <dd className="mt-1 text-paper">{roll.taxStatus}</dd>
          </div>
        )}
        {roll?.useType && (
          <div>
            <dt className="text-xs uppercase tracking-wider text-faint">Assessor use type</dt>
            <dd className="mt-1 text-paper">{roll.useType}</dd>
          </div>
        )}
        {roll?.legalDescription && (
          <div className="col-span-2">
            <dt className="text-xs uppercase tracking-wider text-faint">Legal description</dt>
            <dd className="mt-1 text-muted">{truncate(roll.legalDescription, 120)}</dd>
          </div>
        )}
        {owner?.mailingAddress && (
          <div className="col-span-2">
            <dt className="text-xs uppercase tracking-wider text-faint">Owner mailing address</dt>
            <dd className="mt-1 text-muted">{owner.mailingAddress}</dd>
          </div>
        )}
      </dl>
    </Card>
  );
}
