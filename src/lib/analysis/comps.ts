import type { Comp, Property } from "@/lib/types";

export interface CompStats {
  count: number;
  avgPricePerSqft: number;
  medianPricePerSqft: number;
  minPricePerSqft: number;
  maxPricePerSqft: number;
  avgAdjustedPrice: number;
  /** weighted value estimate using similarity as the weight */
  reconciledValue: number;
  /** low/high band around the reconciled value */
  low: number;
  high: number;
  /** implied $/sqft of the subject at the reconciled value */
  subjectPricePerSqft: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function compStats(property: Property): CompStats {
  const comps = property.comps;
  if (comps.length === 0) {
    return {
      count: 0,
      avgPricePerSqft: property.pricePerSqft,
      medianPricePerSqft: property.pricePerSqft,
      minPricePerSqft: property.pricePerSqft,
      maxPricePerSqft: property.pricePerSqft,
      avgAdjustedPrice: property.estimatedValue,
      reconciledValue: property.estimatedValue,
      low: property.estimatedValueLow,
      high: property.estimatedValueHigh,
      subjectPricePerSqft: property.pricePerSqft,
    };
  }

  const psf = comps.map((c) => c.pricePerSqft);
  const adjusted = comps.map((c) => c.adjustedPrice);

  // Similarity-weighted reconciliation of adjusted prices.
  const totalWeight = comps.reduce((s, c) => s + c.similarity, 0);
  const reconciledValue =
    totalWeight > 0
      ? comps.reduce((s, c) => s + c.adjustedPrice * c.similarity, 0) / totalWeight
      : avg(adjusted);

  const spread = (Math.max(...adjusted) - Math.min(...adjusted)) / 2;
  const band = Math.max(spread * 0.5, reconciledValue * 0.04);

  return {
    count: comps.length,
    avgPricePerSqft: avg(psf),
    medianPricePerSqft: median(psf),
    minPricePerSqft: Math.min(...psf),
    maxPricePerSqft: Math.max(...psf),
    avgAdjustedPrice: avg(adjusted),
    reconciledValue,
    low: reconciledValue - band,
    high: reconciledValue + band,
    subjectPricePerSqft: property.sqft > 0 ? reconciledValue / property.sqft : property.pricePerSqft,
  };
}

function avg(arr: number[]): number {
  return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
}

/** Sort comps by descending similarity (best first). */
export function rankComps(comps: Comp[]): Comp[] {
  return [...comps].sort((a, b) => b.similarity - a.similarity);
}

/** Scatter points for $/sqft vs sale price, plus the subject marker. */
export interface CompScatterPoint {
  id: string;
  sqft: number;
  price: number;
  pricePerSqft: number;
  similarity: number;
  isSubject: boolean;
  label: string;
}

export function compScatterData(property: Property): CompScatterPoint[] {
  const points: CompScatterPoint[] = property.comps.map((c) => ({
    id: c.id,
    sqft: c.sqft,
    price: c.soldPrice,
    pricePerSqft: c.pricePerSqft,
    similarity: c.similarity,
    isSubject: false,
    label: c.address.line1,
  }));
  points.push({
    id: property.id,
    sqft: property.sqft,
    price: property.estimatedValue,
    pricePerSqft: property.pricePerSqft,
    similarity: 100,
    isSubject: true,
    label: "Subject",
  });
  return points;
}
