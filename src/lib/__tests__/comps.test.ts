import { describe, it, expect } from "vitest";
import { compStats, rankComps } from "@/lib/analysis/comps";
import { makeProperty, makeComp } from "./fixtures";

describe("compStats — similarity-weighted reconciliation", () => {
  it("reconciles adjusted prices weighted by similarity on a small fixture", () => {
    const property = makeProperty({
      sqft: 2_000,
      comps: [
        makeComp({ id: "a", adjustedPrice: 480_000, similarity: 60, pricePerSqft: 240 }),
        makeComp({ id: "b", adjustedPrice: 520_000, similarity: 40, pricePerSqft: 260 }),
      ],
    });

    const stats = compStats(property);

    expect(stats.count).toBe(2);

    // reconciled = (480k*60 + 520k*40) / (60+40) = 49,600,000 / 100 = 496,000
    expect(stats.reconciledValue).toBeCloseTo(496_000, 6);

    // avg adjusted = (480k + 520k) / 2 = 500,000
    expect(stats.avgAdjustedPrice).toBeCloseTo(500_000, 6);

    // $/sqft stats over [240, 260]
    expect(stats.avgPricePerSqft).toBeCloseTo(250, 6);
    expect(stats.minPricePerSqft).toBe(240);
    expect(stats.maxPricePerSqft).toBe(260);

    // band = max( (520k-480k)/2 * 0.5 = 10,000 , 496,000 * 0.04 = 19,840 ) = 19,840
    expect(stats.low).toBeCloseTo(496_000 - 19_840, 6);
    expect(stats.high).toBeCloseTo(496_000 + 19_840, 6);

    // subject $/sqft = reconciled / sqft = 496,000 / 2,000 = 248
    expect(stats.subjectPricePerSqft).toBeCloseTo(248, 6);
  });

  it("computes an even-count median as the mean of the two middle values", () => {
    const property = makeProperty({
      comps: [
        makeComp({ id: "a", pricePerSqft: 200, similarity: 50 }),
        makeComp({ id: "b", pricePerSqft: 220, similarity: 50 }),
        makeComp({ id: "c", pricePerSqft: 260, similarity: 50 }),
        makeComp({ id: "d", pricePerSqft: 300, similarity: 50 }),
      ],
    });
    // sorted [200,220,260,300] → median = (220 + 260) / 2 = 240
    expect(compStats(property).medianPricePerSqft).toBe(240);
  });

  it("computes an odd-count median as the middle value", () => {
    const property = makeProperty({
      comps: [
        makeComp({ id: "a", pricePerSqft: 200, similarity: 50 }),
        makeComp({ id: "b", pricePerSqft: 260, similarity: 50 }),
        makeComp({ id: "c", pricePerSqft: 300, similarity: 50 }),
      ],
    });
    // sorted [200,260,300] → median = 260
    expect(compStats(property).medianPricePerSqft).toBe(260);
  });

  it("falls back to the subject's own figures when there are no comps (no fabrication)", () => {
    const property = makeProperty({
      comps: [],
      pricePerSqft: 275,
      estimatedValue: 512_000,
      estimatedValueLow: 500_000,
      estimatedValueHigh: 524_000,
    });
    const stats = compStats(property);
    expect(stats.count).toBe(0);
    expect(stats.avgPricePerSqft).toBe(275);
    expect(stats.reconciledValue).toBe(512_000);
    expect(stats.low).toBe(500_000);
    expect(stats.high).toBe(524_000);
  });

  it("uses a simple average when every comp similarity is zero (no NaN)", () => {
    const property = makeProperty({
      comps: [
        makeComp({ id: "a", adjustedPrice: 400_000, similarity: 0 }),
        makeComp({ id: "b", adjustedPrice: 600_000, similarity: 0 }),
      ],
    });
    // totalWeight 0 → unweighted mean = 500,000, not NaN
    expect(compStats(property).reconciledValue).toBeCloseTo(500_000, 6);
  });
});

describe("rankComps", () => {
  it("sorts comps by descending similarity without mutating the input", () => {
    const input = [
      makeComp({ id: "low", similarity: 30 }),
      makeComp({ id: "high", similarity: 95 }),
      makeComp({ id: "mid", similarity: 60 }),
    ];
    const ranked = rankComps(input);
    expect(ranked.map((c) => c.id)).toEqual(["high", "mid", "low"]);
    // original array order is preserved (pure function)
    expect(input.map((c) => c.id)).toEqual(["low", "high", "mid"]);
  });
});
