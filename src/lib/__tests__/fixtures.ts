import type { Comp, Property } from "@/lib/types";

/**
 * Deterministic, minimal fixtures for the smoke suite. No randomness, no I/O.
 * Numbers are chosen so the math in the tests is hand-checkable.
 */

export function makeComp(overrides: Partial<Comp> = {}): Comp {
  const base: Comp = {
    id: "comp-1",
    address: { line1: "1 Test St", city: "Austin", state: "TX", zip: "78745" },
    geo: { lat: 30.2, lng: -97.8 },
    distanceMi: 0.5,
    soldDate: "2024-01-15",
    soldPrice: 500_000,
    beds: 3,
    baths: 2,
    sqft: 2_000,
    lotSqft: 6_000,
    yearBuilt: 2005,
    pricePerSqft: 250,
    similarity: 90,
    adjustments: [],
    adjustedPrice: 500_000,
  };
  return { ...base, ...overrides };
}

/**
 * A minimal but internally-consistent subject property. Override any field per
 * test. Defaults: 2,000 sqft, $500k list, $520k AVM, $2,800 rent, no comps.
 */
export function makeProperty(overrides: Partial<Property> = {}): Property {
  const base: Property = {
    id: "subj-1",
    slug: "1428-cypress-bend-dr",
    address: { line1: "1428 Cypress Bend Dr", city: "Austin", state: "TX", zip: "78745" },
    geo: { lat: 30.21, lng: -97.81 },
    type: "single_family",
    status: "for_sale",
    listPrice: 500_000,
    estimatedValue: 520_000,
    estimatedValueLow: 495_000,
    estimatedValueHigh: 545_000,
    rentEstimate: 2_800,
    beds: 3,
    baths: 2,
    sqft: 2_000,
    lotSqft: 6_000,
    yearBuilt: 2005,
    stories: 1,
    parking: 2,
    condition: "average",
    hoaMonthly: 0,
    neighborhood: "South Austin",
    schoolRating: 7,
    walkScore: 55,
    description: "Test fixture.",
    features: [],
    pricePerSqft: 250,
    taxHistory: [
      {
        year: 2023,
        assessedValue: 480_000,
        landValue: 120_000,
        improvementValue: 360_000,
        taxAmount: 8_400,
        effectiveRate: 0.0175,
      },
    ],
    saleHistory: [],
    comps: [],
  };
  return { ...base, ...overrides };
}
