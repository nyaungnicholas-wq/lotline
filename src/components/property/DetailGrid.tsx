import type { ReactNode } from "react";
import {
  BedDouble,
  Bath,
  Ruler,
  Trees,
  CalendarDays,
  Layers,
  Car,
  Building2,
  Sparkles,
  GraduationCap,
  Footprints,
  Banknote,
} from "lucide-react";
import type { Property } from "@/lib/types";
import {
  conditionLabel,
  currency,
  number,
  perSqft,
  propertyTypeLabel,
} from "@/lib/format";

interface DetailRow {
  label: string;
  value: ReactNode;
  icon: ReactNode;
}

/** Dense, scannable grid of every concrete fact about the property. */
export function DetailGrid({ property }: { property: Property }) {
  const lotAcres = property.lotSqft / 43_560;
  const rows: DetailRow[] = [
    { label: "Bedrooms", value: number(property.beds), icon: <BedDouble className="h-4 w-4" /> },
    { label: "Bathrooms", value: property.baths, icon: <Bath className="h-4 w-4" /> },
    { label: "Living area", value: `${number(property.sqft)} sqft`, icon: <Ruler className="h-4 w-4" /> },
    {
      label: "Lot size",
      value: `${number(property.lotSqft)} sqft · ${lotAcres.toFixed(2)} ac`,
      icon: <Trees className="h-4 w-4" />,
    },
    { label: "Year built", value: number(property.yearBuilt), icon: <CalendarDays className="h-4 w-4" /> },
    { label: "Stories", value: property.stories, icon: <Layers className="h-4 w-4" /> },
    { label: "Parking", value: `${property.parking} spaces`, icon: <Car className="h-4 w-4" /> },
    { label: "Type", value: propertyTypeLabel(property.type), icon: <Building2 className="h-4 w-4" /> },
    { label: "Condition", value: conditionLabel(property.condition), icon: <Sparkles className="h-4 w-4" /> },
    { label: "Price / sqft", value: perSqft(property.pricePerSqft), icon: <Banknote className="h-4 w-4" /> },
    { label: "School rating", value: property.schoolRating ? `${property.schoolRating}/10` : "—", icon: <GraduationCap className="h-4 w-4" /> },
    { label: "Walk score", value: property.walkScore ? `${property.walkScore}/100` : "—", icon: <Footprints className="h-4 w-4" /> },
  ];

  if (property.hoaMonthly > 0) {
    rows.push({
      label: "HOA",
      value: `${currency(property.hoaMonthly)}/mo`,
      icon: <Building2 className="h-4 w-4" />,
    });
  }

  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-white/[0.06] sm:grid-cols-3 lg:grid-cols-4">
      {rows.map((row) => (
        <div key={row.label} className="bg-ink-900 p-4">
          <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-faint">
            <span className="text-teal-300/80">{row.icon}</span>
            {row.label}
          </dt>
          <dd className="mt-1.5 font-display text-lg font-semibold tnum text-paper">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
