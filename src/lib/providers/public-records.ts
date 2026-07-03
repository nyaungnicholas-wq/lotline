import "server-only";
import type { CountyAssessment, DeedRecord, OwnerInfo, Property } from "@/lib/types";
import { Rng } from "@/lib/prng";
import { lookupCountyRecord, type CountyRecord } from "./county";

/**
 * Public-records adapter (DATA_STRATEGY.md §3): ownership, APN, zoning, and the
 * last recorded deed. Used by the merge/resolver layer as an ENRICHMENT source
 * — it fills fields the listing channels don't carry, tagged
 * source: "public_records".
 *
 * Live paths, in priority order:
 *   1. ATTOM (one key, nationwide) via ATTOM_API_KEY — the only source that
 *      returns owner names.
 *   2. Official county assessor adapters (keyless, government backends —
 *      LA County portal API, SF DataSF roll). These publish NO owner names
 *      (California privacy) and NO sale history, so those fields stay unset.
 *   3. Demo properties get DETERMINISTIC synthetic records (seeded PRNG,
 *      clearly labeled "County records (demo)") so the resolver + provenance
 *      UI are fully demonstrable; real addresses get nothing rather than
 *      fabricated owners.
 */

export interface PublicRecords {
  /** Only ATTOM (and the demo synthesizer) carry owners — county sources never do. */
  owner?: OwnerInfo;
  apn: string;
  zoning?: string;
  lastDeed?: DeedRecord;
  /** Assessment-roll facts when served by an official county adapter. */
  countyAssessment?: CountyAssessment;
  /** true when served by ATTOM or a county source; false = synthetic demo record */
  live: boolean;
  label: string;
}

/* ── ATTOM (live, env-gated) ── */

interface AttomProfileResponse {
  property?: Array<{
    identifier?: { apn?: string };
    lot?: { zoningType?: string };
    assessment?: { owner?: { owner1?: { fullName?: string }; absenteeOwnerStatus?: string; mailingAddressOneLine?: string } };
    sale?: { saleTransDate?: string; saleAmountData?: { saleAmt?: number; saleTransType?: string } };
  }>;
}

async function attomRecords(property: Property): Promise<PublicRecords | null> {
  const key = process.env.ATTOM_API_KEY;
  if (!key) return null;
  const params = new URLSearchParams({
    address1: property.address.line1,
    address2: `${property.address.city}, ${property.address.state} ${property.address.zip}`,
  });
  let res: Response;
  try {
    res = await fetch(
      `https://api.gateway.attomdata.com/propertyapi/v1.0.0/property/basicprofile?${params}`,
      { headers: { apikey: key, Accept: "application/json" }, cache: "no-store" },
    );
  } catch {
    return null; // transient network failure — enrichment degrades silently
  }
  if (!res.ok) return null;
  let body: AttomProfileResponse;
  try {
    body = (await res.json()) as AttomProfileResponse;
  } catch {
    return null;
  }
  const rec = body.property?.[0];
  const ownerName = rec?.assessment?.owner?.owner1?.fullName;
  if (!rec || !ownerName) return null;
  // ATTOM absenteeOwnerStatus is a code: "O" = owner-occupied, "A"/"S" = absentee.
  const absenteeCode = (rec.assessment?.owner?.absenteeOwnerStatus ?? "").trim().toUpperCase();
  const absentee = absenteeCode === "A" || absenteeCode === "S" || absenteeCode.includes("ABSENTEE");
  return {
    owner: {
      name: ownerName,
      occupancy: absentee ? "absentee" : "owner_occupied",
      mailingAddress: rec.assessment?.owner?.mailingAddressOneLine,
    },
    apn: rec.identifier?.apn ?? "—",
    zoning: rec.lot?.zoningType,
    lastDeed: rec.sale?.saleTransDate
      ? {
          date: rec.sale.saleTransDate.slice(0, 10),
          type: "Deed transfer",
          price: rec.sale.saleAmountData?.saleAmt,
        }
      : undefined,
    live: true,
    label: "County records (ATTOM)",
  };
}

/* ── demo synthesis (deterministic, demo properties only) ── */

const DEMO_SURNAMES = [
  "Alvarez", "Bennett", "Carmichael", "Delgado", "Eriksen", "Fontaine",
  "Grantham", "Holloway", "Iverson", "Jacobs", "Kowalski", "Lindqvist",
  "Moreau", "Nakamura", "Okafor", "Pemberton",
];
const DEMO_FIRST = [
  "Ada", "Bruce", "Carla", "Devon", "Elena", "Frank", "Grace", "Hank",
  "Iris", "Jonah", "Kira", "Leo", "Mona", "Nils", "Opal", "Pete",
];
const ZONING = ["R-1 Single-family", "R-2 Low-density residential", "PUD Planned unit", "R-1A Suburban residential"];
const DEED_TYPES = ["Warranty deed", "Special warranty deed", "Grant deed"];

function demoRecords(property: Property): PublicRecords {
  const rng = new Rng(`lotline-records-${property.id}`);
  const name = `${rng.pick(DEMO_FIRST)} ${rng.pick(DEMO_SURNAMES)}`;
  const absentee = rng.chance(0.3);
  const lastSold = property.saleHistory.filter((e) => e.kind === "sold").at(-1);
  return {
    owner: {
      name: absentee && rng.chance(0.4) ? `${name} Family Trust` : name,
      occupancy: absentee ? "absentee" : "owner_occupied",
      mailingAddress: absentee
        ? `PO Box ${rng.int(100, 9899)}, ${property.address.city}, ${property.address.state}`
        : undefined,
    },
    apn: `${rng.int(100, 999)}-${rng.int(10, 99)}-${rng.int(100, 999)}`,
    zoning: property.type === "condo" ? "R-3 Multi-unit residential" : rng.pick(ZONING),
    lastDeed: lastSold
      ? { date: lastSold.date, type: rng.pick(DEED_TYPES), price: lastSold.price }
      : undefined,
    live: false,
    label: "County records (demo)",
  };
}

const isDemoPropertyId = (id: string) => /^p-\d{3}$/.test(id);

/* ── official county assessor adapters (keyless, government backends) ── */

function countyToPublicRecords(record: CountyRecord): PublicRecords {
  const assessment: CountyAssessment = {
    year: record.assessedYear,
    land: record.assessedLand,
    improvements: record.assessedImprovements,
    taxStatus: record.taxStatus,
    useType: record.useType,
    legalDescription: record.legalDescription,
    sqftMain: record.sqftMain,
    sqftLot: record.sqftLot,
  };
  const hasAssessment = Object.values(assessment).some((v) => v !== undefined);
  return {
    // NO owner — California county sources do not publish owner names.
    apn: record.apn,
    zoning: record.zoning,
    ...(hasAssessment ? { countyAssessment: assessment } : {}),
    live: true,
    label: record.sourceLabel,
  };
}

/**
 * Public-records lookup for a property. ATTOM when configured; official county
 * assessor data (keyless) for covered CA addresses; synthetic demo records for
 * demo homes; null (no fabrication) for everything else.
 */
export async function fetchPublicRecords(property: Property): Promise<PublicRecords | null> {
  const live = await attomRecords(property);
  if (live) return live;
  try {
    const county = await lookupCountyRecord(property.address);
    if (county) return countyToPublicRecords(county);
  } catch {
    // county enrichment degrades silently — never fail the page over it
  }
  if (isDemoPropertyId(property.id)) return demoRecords(property);
  return null;
}
