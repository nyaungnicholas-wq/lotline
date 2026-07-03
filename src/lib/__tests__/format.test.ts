import { describe, it, expect } from "vitest";
import {
  currency,
  currencyCents,
  compactCurrency,
  number,
  percent,
  percentValue,
  signedCurrency,
} from "@/lib/format";

describe("currency", () => {
  it("rounds to whole dollars with a grouped $ format", () => {
    expect(currency(1_250_000)).toBe("$1,250,000");
    expect(currency(1_250_000.49)).toBe("$1,250,000"); // rounds down
    expect(currency(1_250_000.5)).toBe("$1,250,001"); // rounds up
    expect(currency(0)).toBe("$0");
  });

  it("formats negatives with a leading minus", () => {
    expect(currency(-8_500)).toBe("-$8,500");
  });
});

describe("currencyCents", () => {
  it("always shows two decimal places", () => {
    expect(currencyCents(1_250)).toBe("$1,250.00");
    expect(currencyCents(1_250.5)).toBe("$1,250.50");
  });
});

describe("compactCurrency", () => {
  it("abbreviates millions and thousands", () => {
    expect(compactCurrency(1_250_000)).toBe("$1.25M");
    expect(compactCurrency(940_000)).toBe("$940K");
    expect(compactCurrency(720)).toBe("$720");
  });

  it("drops decimals once the rounded magnitude reaches 10M", () => {
    // 9,997,000 rounds to $10M (not $10.00M)
    expect(compactCurrency(9_997_000)).toBe("$10M");
  });

  it("promotes a value that rounds up to 1000K into the M format", () => {
    // 999,500 → 1000K → promote to $1.00M
    expect(compactCurrency(999_500)).toBe("$1.00M");
  });

  it("keeps the sign on negatives", () => {
    expect(compactCurrency(-1_250_000)).toBe("-$1.25M");
    expect(compactCurrency(-720)).toBe("-$720");
  });
});

describe("number", () => {
  it("groups thousands and rounds", () => {
    expect(number(1_250)).toBe("1,250");
    expect(number(1_249.6)).toBe("1,250");
  });
});

describe("percent", () => {
  it("scales a fraction to a percentage string with default 1 digit", () => {
    expect(percent(0.0182)).toBe("1.8%");
    expect(percent(0.07)).toBe("7.0%");
  });

  it("honors a custom digit count", () => {
    expect(percent(0.0182, 2)).toBe("1.82%");
    expect(percent(0.5, 0)).toBe("50%");
  });
});

describe("percentValue", () => {
  it("treats the input as an already-scaled percentage", () => {
    expect(percentValue(7.4)).toBe("7.4%");
    expect(percentValue(7.4, 0)).toBe("7%");
  });
});

describe("signedCurrency", () => {
  it("prefixes + for non-negative and - for negative amounts", () => {
    expect(signedCurrency(24_000)).toBe("+$24,000");
    expect(signedCurrency(0)).toBe("+$0");
    expect(signedCurrency(-8_500)).toBe("-$8,500");
  });
});
