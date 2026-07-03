import { describe, it, expect } from "vitest";
import { encodeBrand, decodeBrand, coerceBrand, type BrandProfile } from "@/lib/brand";

describe("encodeBrand / decodeBrand round-trip", () => {
  it("round-trips a full brand profile", () => {
    const brand: BrandProfile = {
      name: "Jane Agent",
      brokerage: "eXp Masters",
      phone: "+1 (555) 123-4567",
      tagline: "Your South Austin specialist",
    };
    const token = encodeBrand(brand);
    expect(token.length).toBeGreaterThan(0);
    expect(decodeBrand(token)).toEqual(brand);
  });

  it("round-trips unicode and URL-hostile characters intact", () => {
    const brand: BrandProfile = {
      name: "José & María",
      tagline: "Homes ½ off? No — honest pricing ✓",
    };
    const token = encodeBrand(brand);
    expect(decodeBrand(token)).toEqual(brand);
  });

  it("encodes null/empty brand to an empty string", () => {
    expect(encodeBrand(null)).toBe("");
    // An all-empty profile coerces to null, so it also encodes to "".
    expect(encodeBrand({} as BrandProfile)).toBe("");
  });
});

describe("decodeBrand — malformed input yields null (never throws)", () => {
  it("returns null for undefined / null / empty token", () => {
    expect(decodeBrand(undefined)).toBeNull();
    expect(decodeBrand(null)).toBeNull();
    expect(decodeBrand("")).toBeNull();
  });

  it("returns null for a non-base64 / garbage token", () => {
    expect(decodeBrand("%%%not-a-token%%%")).toBeNull();
    expect(decodeBrand("not base64 at all!!!")).toBeNull();
  });

  it("returns null when the decoded payload is valid base64 but not brand JSON", () => {
    // base64 of the string "hello" — decodes fine, but JSON.parse fails.
    expect(decodeBrand("aGVsbG8=")).toBeNull();
  });

  it("returns null when the decoded JSON is an array, not a brand object", () => {
    // base64 of "[1,2,3]" — valid JSON, but coerceBrand rejects arrays.
    const token = Buffer.from("[1,2,3]", "utf8").toString("base64");
    expect(decodeBrand(token)).toBeNull();
  });
});

describe("coerceBrand — sanitizes and caps fields", () => {
  it("keeps only recognized string fields and trims/caps them", () => {
    const raw = {
      name: "  Jane  ",
      brokerage: "eXp",
      phone: "555",
      tagline: "hi",
      junk: "ignored",
      count: 5,
    };
    expect(coerceBrand(raw)).toEqual({
      name: "Jane",
      brokerage: "eXp",
      phone: "555",
      tagline: "hi",
    });
  });

  it("truncates an over-long name to 60 characters", () => {
    const long = "x".repeat(200);
    const result = coerceBrand({ name: long });
    expect(result?.name?.length).toBe(60);
  });

  it("returns null for non-objects, arrays, and empty results", () => {
    expect(coerceBrand(null)).toBeNull();
    expect(coerceBrand("string")).toBeNull();
    expect(coerceBrand([1, 2, 3])).toBeNull();
    expect(coerceBrand({})).toBeNull();
    expect(coerceBrand({ unknown: "field" })).toBeNull();
  });
});
