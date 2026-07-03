import Link from "next/link";
import { Bath, BedDouble, Ruler } from "lucide-react";
import type { PropertySummary } from "@/lib/types";
import { PropertyImage } from "./PropertyImage";
import { Badge } from "./Badge";
import {
  compactCurrency,
  conditionLabel,
  currency,
  number,
  perSqft,
  propertyTypeLabel,
  statusLabel,
} from "@/lib/format";
import { cn } from "@/lib/cn";

const STATUS_TONE = {
  for_sale: "gain",
  pending: "warn",
  off_market: "neutral",
  sold: "azure",
} as const;

export function PropertyCard({
  property,
  className,
  prefetch = true,
}: {
  property: PropertySummary;
  className?: string;
  /** Set false for REAL (RentCast-address) ids — their /property page isn't in
   *  generateStaticParams, so viewport prefetch would bill up to 3 RentCast
   *  lookups per card with zero clicks. Click-through still works. */
  prefetch?: boolean;
}) {
  const price = property.listPrice ?? property.estimatedValue;
  // Sandbox feeds (Repliers / SimplyRETS test data) use these id prefixes.
  // Flag every such card so a fictional listing can never be mistaken for real.
  const isSandbox = property.id.startsWith("repliers-") || property.id.startsWith("mls-");
  return (
    <Link
      href={`/property/${property.id}`}
      prefetch={prefetch}
      className={cn(
        "group relative block overflow-hidden rounded-2xl glass transition-all duration-300 hover:-translate-y-1 hover:border-[var(--line-strong)] hover:glow-teal",
        className,
      )}
    >
      <div className="relative">
        <PropertyImage
          seed={property.slug}
          alt={`Illustrative rendering of ${property.address.line1}, ${property.address.city}`}
          rounded="rounded-none"
          className="aspect-[16/10] w-full"
        />
        <div className="absolute left-3 top-3 flex gap-2">
          <Badge tone={STATUS_TONE[property.status]}>{statusLabel(property.status)}</Badge>
        </div>
        {isSandbox && (
          <div className="absolute right-3 top-3">
            <Badge tone="warn" className="uppercase tracking-wide backdrop-blur-sm">
              Sample
            </Badge>
          </div>
        )}
        <div className="absolute bottom-3 left-3">
          <div className="font-display text-2xl font-semibold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.7)]">
            {currency(price)}
          </div>
          <div className="text-xs text-white/80">
            {property.listPrice ? "List price" : "Est. value"} · {perSqft(property.pricePerSqft)}
          </div>
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-medium text-paper">{property.address.line1}</div>
            <div className="text-sm text-muted">
              {property.neighborhood} · {property.address.city}, {property.address.state}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-3 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <BedDouble className="h-4 w-4 text-faint" /> {property.beds}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Bath className="h-4 w-4 text-faint" /> {property.baths}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Ruler className="h-4 w-4 text-faint" /> {number(property.sqft)} sqft
          </span>
        </div>

        <div className="mt-3 flex items-center gap-2 border-t border-white/8 pt-3 text-xs text-faint">
          <span>{propertyTypeLabel(property.type)}</span>
          <span aria-hidden>·</span>
          <span>{conditionLabel(property.condition)}</span>
          <span className="ml-auto font-mono text-teal-300">{compactCurrency(price)}</span>
        </div>
      </div>
    </Link>
  );
}
