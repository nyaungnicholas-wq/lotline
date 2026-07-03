/** Formatting helpers. Use these everywhere so numbers are consistent. */

const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const USD_CENTS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const NUM = new Intl.NumberFormat("en-US");

/** $1,250,000 */
export function currency(n: number): string {
  return USD.format(Math.round(n));
}

/** $1,250.00 */
export function currencyCents(n: number): string {
  return USD_CENTS.format(n);
}

/** $1.25M / $940K / $720 — compact for tight UI. */
export function compactCurrency(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    // Choose decimals by the *rounded* magnitude so 9,997,000 → "$10M", not "$10.00M".
    const decimals = Math.round(m * 100) / 100 >= 10 ? 0 : 2;
    return `${sign}$${m.toFixed(decimals)}M`;
  }
  if (abs >= 1_000) {
    const kRounded = Math.round(abs / 1_000);
    // e.g. 999,500 rounds to 1000K — promote to the M format instead.
    if (kRounded >= 1_000) {
      const m = abs / 1_000_000;
      const decimals = Math.round(m * 100) / 100 >= 10 ? 0 : 2;
      return `${sign}$${m.toFixed(decimals)}M`;
    }
    return `${sign}$${kRounded}K`;
  }
  return `${sign}$${Math.round(abs)}`;
}

/** 1,250 */
export function number(n: number): string {
  return NUM.format(Math.round(n));
}

/** 1.82% (input is a fraction, e.g. 0.0182) */
export function percent(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

/** 7.4% (input is already a percentage value, e.g. 7.4) */
export function percentValue(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

/** +$24,000 / -$8,500 — signed money. */
export function signedCurrency(n: number): string {
  return `${n >= 0 ? "+" : "-"}${currency(Math.abs(n))}`;
}

/** $284 / sqft */
export function perSqft(n: number): string {
  return `${currency(n)}/sqft`;
}

/** "Aug 2023" */
export function monthYear(iso: string): string {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** "Aug 12, 2023" */
export function longDate(iso: string): string {
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** 3 bd · 2 ba · 1,840 sqft */
export function specLine(beds: number, baths: number, sqft: number): string {
  return `${beds} bd · ${baths} ba · ${number(sqft)} sqft`;
}

const TYPE_LABELS: Record<string, string> = {
  single_family: "Single Family",
  condo: "Condo",
  townhouse: "Townhouse",
  multi_family: "Multi-Family",
  land: "Land",
};
export function propertyTypeLabel(t: string): string {
  return TYPE_LABELS[t] ?? t;
}

const STATUS_LABELS: Record<string, string> = {
  for_sale: "For Sale",
  pending: "Pending",
  off_market: "Off Market",
  sold: "Sold",
};
export function statusLabel(s: string): string {
  return STATUS_LABELS[s] ?? s;
}

const CONDITION_LABELS: Record<string, string> = {
  pristine: "Pristine",
  updated: "Updated",
  average: "Average",
  dated: "Dated",
  distressed: "Distressed",
};
export function conditionLabel(c: string): string {
  return CONDITION_LABELS[c] ?? c;
}
