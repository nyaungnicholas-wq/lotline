/**
 * County assessor record (DATA_STRATEGY.md §3 — official government data).
 *
 * The normalized shape every county adapter maps into. Only fields the county
 * actually returned are set — anything the assessor didn't publish stays
 * undefined (never fabricated). California county sources do NOT publish owner
 * names, so this shape intentionally has no owner field.
 */
export interface CountyRecord {
  /** County name, e.g. "Los Angeles" / "San Francisco". */
  county: string;
  /** Assessor parcel number (AIN / APN / block-lot). */
  apn: string;
  /** Assessor use classification, e.g. "Single Family Residence". */
  useType?: string;
  yearBuilt?: number;
  beds?: number;
  baths?: number;
  units?: number;
  /** Main improvement square footage per the roll. */
  sqftMain?: number;
  /** Lot square footage per the roll. */
  sqftLot?: number;
  /** Zoning designation as published by the assessor. */
  zoning?: string;
  /** e.g. "CURRENT" (LA County). Not all counties publish it. */
  taxStatus?: string;
  /** Assessment roll year the values below belong to. */
  assessedYear?: number;
  assessedLand?: number;
  assessedImprovements?: number;
  legalDescription?: string;
  /** Honest human-readable source, e.g. "LA County Assessor (official)". */
  sourceLabel: string;
  /** Where the record can be verified. */
  sourceUrl: string;
}
