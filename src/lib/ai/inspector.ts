import "server-only";
import type { Condition, Property } from "@/lib/types";
import { CONDITION_DEFAULT_SCOPES, CONDITION_PROFILE } from "@/lib/data/cost-tables";
import { REMODEL_SCOPES, scopeById } from "@/lib/analysis/remodel";
import { Rng } from "@/lib/prng";
import { claudeMessages, hasClaudeKey, type ClaudeImageSource } from "./claude-guard";
import { safeFetch } from "./safe-fetch";

/**
 * Inspector — the "first image power" (LOTLINE_AI_VISION.md, locked decision):
 * read a property's listing photos with Claude vision → condition score,
 * detected features, flagged defects → recommended remodel scopes that
 * AUTO-POPULATE the remodel estimator (instead of setting condition by hand).
 *
 * Photo path (real photos + ANTHROPIC_API_KEY): Claude vision, cap-guarded.
 * Demo path (synthetic homes, or no key): a deterministic seeded analysis
 * derived from the property's condition — clearly labeled, same shape.
 */

export type FindingSeverity = "info" | "minor" | "major";

export interface InspectionFinding {
  area: string; // "Kitchen", "Roof / exterior", "Bath", ...
  note: string;
  severity: FindingSeverity;
}

export interface InspectionReport {
  overallCondition: Condition;
  /** 0–100; higher = better condition */
  conditionScore: number;
  summary: string;
  findings: InspectionFinding[];
  detectedFeatures: string[];
  /** remodel-estimator scope ids the photos justify — feeds the estimator */
  recommendedScopes: { id: string; label: string; reason: string }[];
  verification: { note: string };
  photoCount: number;
  /** "vision" = Claude read real photos; "demo" = deterministic scripted analysis */
  source: "vision" | "demo";
}

/* ── deterministic demo path ── */

const CONDITION_SCORE: Record<Condition, [number, number]> = {
  pristine: [88, 97],
  updated: [76, 87],
  average: [58, 74],
  dated: [40, 56],
  distressed: [15, 38],
};

const AREA_FOR_SCOPE: Record<string, string> = {
  foundation: "Foundation / structure",
  roof: "Roof / exterior",
  framing: "Structure",
  electrical: "Electrical",
  plumbing: "Plumbing",
  hvac: "HVAC",
  kitchen: "Kitchen",
  bath: "Bathrooms",
  flooring: "Flooring",
  paint_interior: "Walls / paint",
  drywall: "Walls / drywall",
  windows: "Windows",
  siding: "Exterior envelope",
  landscaping: "Yard / curb appeal",
};

const DEMO_DEFECT_NOTES: Record<string, string> = {
  foundation: "hairline settling cracks visible at the slab edge",
  roof: "worn shingles and lifted flashing along the ridge line",
  framing: "sagging visible over the garage opening",
  electrical: "older panel and two-prong outlets in the living areas",
  plumbing: "corrosion at supply fittings; water heater near end of life",
  hvac: "aged condenser unit; register grills discolored",
  kitchen: "dated cabinet boxes, laminate counters, older appliance set",
  bath: "worn vanity, aged tile surround, grout staining",
  flooring: "high-traffic wear and mismatched flooring between rooms",
  paint_interior: "scuffed walls and dated color palette throughout",
  drywall: "patched seams and nail pops in several rooms",
  windows: "single-pane units with visible seal failure",
  siding: "faded exterior paint and isolated trim rot",
  landscaping: "overgrown beds and patchy lawn at the front elevation",
};

function demoInspection(property: Property): InspectionReport {
  const rng = new Rng(`lotline-inspect-${property.id}`);
  const [lo, hi] = CONDITION_SCORE[property.condition];
  const conditionScore = rng.int(lo, hi);
  const scopeIds = CONDITION_DEFAULT_SCOPES[property.condition] ?? [];
  const profile = CONDITION_PROFILE[property.condition];

  const findings: InspectionFinding[] = scopeIds.slice(0, 6).map((id) => ({
    area: AREA_FOR_SCOPE[id] ?? "General",
    note: DEMO_DEFECT_NOTES[id] ?? "shows age consistent with the overall condition",
    severity: ["foundation", "roof", "electrical", "plumbing"].includes(id) ? "major" : "minor",
  }));
  if (findings.length === 0) {
    findings.push({
      area: "General",
      note: "finishes present as recently maintained; no visible defects",
      severity: "info",
    });
  }

  const detectedFeatures = rng
    .shuffle(property.features)
    .slice(0, Math.min(4, property.features.length));

  return {
    overallCondition: property.condition,
    conditionScore,
    summary: `${profile.headline}. ${profile.blurb}`,
    findings,
    detectedFeatures,
    recommendedScopes: scopeIds.map((id) => ({
      id,
      label: scopeById(id)?.label ?? id,
      reason: DEMO_DEFECT_NOTES[id] ?? "consistent with overall condition",
    })),
    verification: {
      note: `Listed as ${property.beds} bd / ${property.baths} ba — demo imagery, so no photo cross-check was performed.`,
    },
    photoCount: 0,
    source: "demo",
  };
}

/* ── Claude vision path ── */

const VALID_CONDITIONS: Condition[] = ["pristine", "updated", "average", "dated", "distressed"];

const INSPECTOR_TOOL = {
  name: "report_inspection",
  description: "Report the photo-based condition inspection of the property.",
  input_schema: {
    type: "object",
    properties: {
      overallCondition: { type: "string", enum: VALID_CONDITIONS },
      conditionScore: { type: "number", description: "0-100, higher is better condition" },
      summary: { type: "string", description: "2-3 sentence overall condition assessment" },
      findings: {
        type: "array",
        items: {
          type: "object",
          properties: {
            area: { type: "string" },
            note: { type: "string" },
            severity: { type: "string", enum: ["info", "minor", "major"] },
          },
          required: ["area", "note", "severity"],
        },
      },
      detectedFeatures: { type: "array", items: { type: "string" } },
      recommendedScopes: {
        type: "array",
        description: `Remodel scopes the photos justify. Valid ids: ${REMODEL_SCOPES.map((s) => s.id).join(", ")}`,
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            reason: { type: "string" },
          },
          required: ["id", "reason"],
        },
      },
      verificationNote: {
        type: "string",
        description: "Do the photos match the listed bed/bath/size? Note mismatches.",
      },
    },
    required: ["overallCondition", "conditionScore", "summary", "findings", "recommendedScopes"],
  },
} as const;

async function fetchPhoto(url: string): Promise<ClaudeImageSource | null> {
  try {
    const res = await safeFetch(url, { cache: "no-store" });
    if (!res || !res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/jpeg";
    const media = ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(type)
      ? (type as ClaudeImageSource["media_type"])
      : "image/jpeg";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 4_500_000) return null; // stay under API image limits
    return { type: "base64", media_type: media, data: buf.toString("base64") };
  } catch {
    return null;
  }
}

/** Fetch a photo as a raw buffer for compositing (no base64 round-trip). */
async function fetchPhotoBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await safeFetch(url, { cache: "no-store" });
    if (!res || !res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > 12_000_000) return null;
    return buf;
  } catch {
    return null;
  }
}

/**
 * Stitch up to 4 listing photos into ONE 2×2 grid JPEG so a single-image
 * transport (NVIDIA vision accepts only 1 image/request) still shows the whole
 * home. sharp is loaded via a guarded DYNAMIC import: if it is absent or
 * compositing fails, this returns null and the caller falls back to sending the
 * single first photo — this never throws.
 */
async function buildMontage(
  photos: string[],
): Promise<{ image: ClaudeImageSource; stitched: number } | null> {
  try {
    const sharp = (await import("sharp")).default;

    const buffers = (await Promise.all(photos.slice(0, 4).map(fetchPhotoBuffer))).filter(
      (b): b is Buffer => b !== null,
    );
    if (buffers.length < 2) return null; // a montage of one photo is not worth it

    const CELL = 640; // per-tile target (montage caps at 1280×1280)
    const cols = buffers.length <= 2 ? buffers.length : 2;
    const rows = Math.ceil(buffers.length / cols);

    const tiles = await Promise.all(
      buffers.map(async (buf, i) => {
        const resized = await sharp(buf)
          .rotate() // honor EXIF orientation before we drop metadata
          .resize(CELL, CELL, { fit: "cover", position: "centre" })
          .toBuffer();
        return {
          input: resized,
          left: (i % cols) * CELL,
          top: Math.floor(i / cols) * CELL,
        };
      }),
    );

    const jpeg = await sharp({
      create: {
        width: cols * CELL,
        height: rows * CELL,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .composite(tiles)
      .jpeg({ quality: 82 })
      .toBuffer();

    if (jpeg.byteLength > 4_500_000) return null; // stay under API image limits

    return {
      image: { type: "base64", media_type: "image/jpeg", data: jpeg.toString("base64") },
      stitched: buffers.length,
    };
  } catch {
    // sharp not installed, or a decode/composite failure — fall back cleanly.
    return null;
  }
}

interface VisionInput {
  overallCondition?: string;
  conditionScore?: number;
  summary?: string;
  findings?: InspectionFinding[];
  detectedFeatures?: string[];
  recommendedScopes?: { id: string; reason: string }[];
  verificationNote?: string;
}

async function visionInspection(property: Property, photos: string[]): Promise<InspectionReport | null> {
  // The transport passes only ONE image to the model (NVIDIA vision accepts a
  // single image/request), so stitch up to 4 photos into one 2×2 montage and
  // send THAT — the model then sees the whole home. If sharp is absent or
  // compositing fails, fall back to the single-first-photo path (never throws).
  const montage = await buildMontage(photos);

  let image: ClaudeImageSource;
  let stitched: number; // how many photos the model actually saw
  if (montage) {
    image = montage.image;
    stitched = montage.stitched;
  } else {
    const first = await fetchPhoto(photos[0] ?? "");
    if (!first) return null;
    image = first;
    stitched = 1;
  }

  const photoWord = stitched === 1 ? "photo" : `photos stitched into one 2×2 montage image`;
  const res = await claudeMessages({
    system:
      "You are Lotline's Inspector: a meticulous property-condition analyst. " +
      "Assess ONLY what the listing photos show. Be conservative: flag visible defects " +
      "(roof wear, water stains, cracks, dated finishes), detect features, score condition, " +
      "and recommend remodel scopes strictly justified by what you can see. " +
      "When you receive a montage, treat each grid cell as a separate listing photo of the same home.",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              `Inspect this property from ${stitched} listing ${photoWord}.\n` +
              `Listed as: ${property.beds} bd / ${property.baths} ba / ${property.sqft} sqft, ` +
              `built ${property.yearBuilt}, ${property.address.city}, ${property.address.state}.\n` +
              `Report via the report_inspection tool.`,
          },
          { type: "image" as const, source: image },
        ],
      },
    ],
    tools: [{ ...INSPECTOR_TOOL, input_schema: { ...INSPECTOR_TOOL.input_schema } }],
    tool_choice: { type: "tool", name: "report_inspection" },
    max_tokens: 2000,
  });

  const toolUse = res.content.find((b) => b.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") return null;
  const input = toolUse.input as VisionInput;

  const overall = VALID_CONDITIONS.includes(input.overallCondition as Condition)
    ? (input.overallCondition as Condition)
    : "average";
  const validScopes = (input.recommendedScopes ?? [])
    .filter((s) => scopeById(s.id))
    .map((s) => ({ id: s.id, label: scopeById(s.id)!.label, reason: s.reason }));

  const usedMontage = stitched > 1;
  const baseSummary = input.summary ?? "Condition assessed from listing photos.";
  const montageNote = usedMontage
    ? ` Read from a ${stitched}-photo 2×2 montage so the whole home was assessed in one pass.`
    : "";
  const baseVerification = input.verificationNote ?? "No bed/bath mismatch flagged from the photos.";

  return {
    overallCondition: overall,
    conditionScore: Math.max(0, Math.min(100, Math.round(input.conditionScore ?? 50))),
    summary: `${baseSummary}${montageNote}`,
    findings: (input.findings ?? []).slice(0, 10),
    detectedFeatures: (input.detectedFeatures ?? []).slice(0, 10),
    recommendedScopes: validScopes,
    verification: {
      note: usedMontage
        ? `${baseVerification} (${stitched} photos stitched into one montage image for analysis.)`
        : baseVerification,
    },
    photoCount: stitched, // reflects how many photos the model actually saw
    source: "vision",
  };
}

/**
 * Run the Inspector on a property. Real photos + a Claude key → vision;
 * otherwise the deterministic demo analysis (same shape, honestly labeled).
 * ClaudeCapError propagates so callers can show the cap notice.
 */
export async function inspectProperty(property: Property): Promise<InspectionReport> {
  const photos = property.photos ?? [];
  if (photos.length > 0 && hasClaudeKey()) {
    const report = await visionInspection(property, photos);
    if (report) return report;
  }
  return demoInspection(property);
}
