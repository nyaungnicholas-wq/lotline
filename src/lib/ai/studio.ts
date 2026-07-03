import "server-only";
import type { Property } from "@/lib/types";
import { defaultScopesFor, estimateRemodel, scopeById } from "@/lib/analysis/remodel";
import { conditionLabel, propertyTypeLabel } from "@/lib/format";

/**
 * Studio — the image-generation specialist (LOTLINE_AI_VISION.md: virtual
 * staging + renovation "after" renders next to the ARV number).
 *
 * Two honest modes:
 *   1. NO KEY (default): composeBrief() produces a production-ready RENDER
 *      BRIEF — the exact generation prompt + parameters — that the user can
 *      paste into any image tool (Higgsfield, fal, Replicate, Midjourney...).
 *      Deterministic, no LLM, never a fake image.
 *   2. KEY CONFIGURED (STUDIO_IMAGE_API_URL + STUDIO_IMAGE_API_KEY):
 *      generateRender() POSTs the brief to the endpoint and returns the real
 *      image URL the provider produced.
 *
 * PROVIDER SEAM — the exact wire contract is provider-specific and this
 * adapter (generateRender) is the SINGLE place to adjust it. The default
 * shape is a generic OpenAI-images/fal-style JSON POST:
 *
 *   POST $STUDIO_IMAGE_API_URL
 *   Authorization: Bearer $STUDIO_IMAGE_API_KEY
 *   { "prompt", "negative_prompt", "image_url"?, "aspect_ratio" }
 *   → { "image_url": "https://..." }
 *
 * For a Higgsfield / fal / Replicate endpoint, remap the body/response keys
 * here — nothing else in the app needs to change. Any failure degrades to
 * the brief-only shape; Studio NEVER fabricates a generated image.
 */

export interface RenderBrief {
  title: string;
  mode: "staging" | "renovation";
  style: string;
  /** Listing photo the render should start from (image-to-image), when one exists. */
  basePhoto?: string;
  prompt: string;
  negativePrompt: string;
  params: { aspectRatio: string; guidance: string };
  /** Renovation only: the remodel math the render illustrates. */
  arvContext?: { scopeLabels: string[]; midCost: number; arv: number };
}

/** Staging style catalog — mirrored in StudioPanel (client can't import server-only). */
export const STUDIO_STYLES = [
  "Modern farmhouse",
  "Scandinavian minimal",
  "Warm contemporary",
  "Japandi",
  "Mid-century modern",
  "Coastal",
];

interface StyleDirective {
  furniture: string;
  materials: string;
  palette: string;
}

const STYLE_DIRECTIVES: Record<string, StyleDirective> = {
  "Modern farmhouse": {
    furniture:
      "slipcovered linen sofa, reclaimed-wood coffee table, woven jute rug, X-back accent chairs, simple iron-frame lighting",
    materials:
      "wide-plank white-oak floors, shiplap accent details, matte-black hardware, honed stone surfaces",
    palette: "warm whites and creams with charcoal and aged-brass accents",
  },
  "Scandinavian minimal": {
    furniture:
      "low-profile light-fabric sofa, pale birch coffee table, paper-shade floor lamp, sparse functional pieces with clean lines",
    materials: "pale ash and birch woods, soft wool and boucle textiles, matte white surfaces",
    palette: "white, pale grey and blond wood with a single muted sage accent",
  },
  "Warm contemporary": {
    furniture:
      "curved boucle sofa, walnut side tables, sculptural table lamps, one large abstract artwork, layered wool rug",
    materials: "walnut and travertine, brushed-brass details, plaster-textured walls",
    palette: "warm neutrals — cream, camel, terracotta and umber",
  },
  Japandi: {
    furniture:
      "low platform seating, clean-lined oak pieces, wabi-sabi ceramics, a single sculptural branch arrangement",
    materials: "light oak and black-stained wood, linen and washi textures, stone accents",
    palette: "warm off-white, tan and black in quiet balance",
  },
  "Mid-century modern": {
    furniture:
      "tufted low sofa on tapered walnut legs, Eames-style lounge chair, globe pendant lighting, geometric-pattern rug",
    materials: "teak and walnut, smoked glass, wool upholstery",
    palette: "mustard, olive and burnt-orange accents over warm wood tones",
  },
  Coastal: {
    furniture:
      "white slipcovered sofa, rattan accent chairs, driftwood-finish tables, light linen drapery",
    materials: "whitewashed oak, rattan and jute, soft cotton-linen weaves",
    palette: "white and sand with soft sea-blue accents",
  },
};

/** How each remodel scope should read in the rendered "after" image. */
const SCOPE_VISUALS: Record<string, string> = {
  foundation: "level floors and crack-free finished surfaces at every wall base",
  roof: "a new architectural-shingle roof with crisp, clean flashing lines",
  framing: "straight, true wall and ceiling lines with no sag or deflection",
  electrical: "modern recessed and fixture lighting with clean switch and outlet plates",
  plumbing: "new plumbing fixtures in a modern finish, no corrosion or staining",
  hvac: "discreet modern HVAC registers, no visible aging equipment",
  kitchen:
    "a fully renovated kitchen — new shaker-style cabinetry, quartz countertops, tiled backsplash, stainless appliances, updated island pendants",
  bath: "renovated bathrooms — new vanity, framed mirror, modern tile surround, updated fixtures",
  flooring: "new engineered-wood flooring running consistently through the living areas",
  paint_interior: "freshly painted walls, ceilings and trim in the style palette",
  drywall: "smooth repaired walls with crisp corners — no patches, cracks or nail pops",
  windows: "new energy-efficient double-pane windows set in the existing openings",
  siding: "a refreshed exterior envelope — repaired siding and trim, cleanly painted",
  landscaping: "tidy curb appeal — edged planting beds, healthy lawn, a defined walkway",
};

/** Scopes whose changes only read from the street; all-exterior briefs frame an elevation shot. */
const EXTERIOR_SCOPES = new Set(["roof", "siding", "landscaping"]);

const LIGHTING_DIRECTIVE =
  "Lighting: soft natural daylight through the existing windows, physically accurate global illumination, gentle shadow falloff.";
const CAMERA_INTERIOR =
  "Camera: full-frame, 24mm lens at f/8, eye level, verticals corrected, wide editorial real-estate composition.";
const CAMERA_EXTERIOR =
  "Camera: full-frame, 35mm lens at f/8, front three-quarter elevation from the street, verticals corrected.";
const REALISM_DIRECTIVE =
  "Realism: high dynamic range, true-to-life material textures, plausible reflections — magazine-quality real-estate photography, not a 3D visualization.";

const NEGATIVE_PROMPT =
  "people, faces, hands, pets, text, captions, watermark, logo, signature, blurry, low resolution, " +
  "distorted geometry, warped or bowed walls, moved or resized windows or doors, altered room layout, " +
  "added rooms or extensions, fisheye distortion, oversaturated colors, cartoon, illustration, painting, " +
  "plastic CGI look, duplicated furniture, floating or clipping objects";

function factsLine(p: Property): string {
  return (
    `a ${p.beds}-bed, ${p.baths}-bath ${propertyTypeLabel(p.type).toLowerCase()} ` +
    `(${p.sqft.toLocaleString()} sqft, built ${p.yearBuilt}) in ${p.neighborhood}, ` +
    `${p.address.city}, ${p.address.state}`
  );
}

/**
 * Compose a render brief. Deterministic — pure string assembly from the
 * property record, the chosen style, and (for renovation) the remodel math.
 * No LLM involved, so the brief is identical for identical inputs.
 */
export function composeBrief(input: {
  property: Property;
  mode: "staging" | "renovation";
  style: string;
  scopeIds?: string[];
}): RenderBrief {
  const { property, mode } = input;
  const style = STUDIO_STYLES.includes(input.style) ? input.style : "Warm contemporary";
  const directive = STYLE_DIRECTIVES[style] ?? STYLE_DIRECTIVES["Warm contemporary"];
  const basePhoto = property.photos?.[0];

  if (mode === "staging") {
    const subject = basePhoto
      ? `Virtually stage the supplied interior photo — the main living area of ${factsLine(property)} — in the ${style} style. ` +
        "Furnish the exact room in the photo; stay true to its size, openings and finishes."
      : `Photorealistic concept interior: the main living area of ${factsLine(property)}, ` +
        `virtually staged in the ${style} style. Keep proportions true to the listed facts.`;
    const prompt = [
      subject,
      `Furnishing: ${directive.furniture}.`,
      `Materials & palette: ${directive.materials}; ${directive.palette}.`,
      LIGHTING_DIRECTIVE,
      CAMERA_INTERIOR,
      REALISM_DIRECTIVE,
      "Constraints: furniture and decor ONLY — keep every wall, window, door, ceiling line and built-in finish exactly where and as it is.",
    ].join("\n");

    return {
      title: `Virtual staging — ${style} · ${property.address.line1}`,
      mode,
      style,
      basePhoto,
      prompt,
      negativePrompt: NEGATIVE_PROMPT,
      params: {
        aspectRatio: "3:2",
        guidance: basePhoto
          ? "CFG 5.5–7 · image-to-image from the base photo at 0.35–0.45 strength so the architecture stays put"
          : "CFG 6–7.5 · text-to-image (no base photo available)",
      },
    };
  }

  /* ── renovation ── */
  const requested = (input.scopeIds ?? []).filter((id) => scopeById(id));
  const scopeIds = requested.length > 0 ? requested : defaultScopesFor(property);
  const estimate = estimateRemodel(property, scopeIds);
  const labels = estimate.lineItems.map((l) => l.scope.label);
  const visuals = scopeIds.map((id) => SCOPE_VISUALS[id]).filter(Boolean);
  const allExterior = scopeIds.length > 0 && scopeIds.every((id) => EXTERIOR_SCOPES.has(id));

  const subject = allExterior
    ? `Photorealistic exterior photograph of ${factsLine(property)} after a renovation, finished in the ${style} style.`
    : `Photorealistic interior photograph — the main living space of ${factsLine(property)} after a renovation, finished in the ${style} style.`;
  const scopeLine =
    visuals.length > 0
      ? `Renovation scope (render the space AFTER this work is complete): ${visuals.join("; ")}.`
      : "Renovation scope: a light cosmetic refresh consistent with the style — no structural changes.";

  const prompt = [
    subject,
    `Current condition before the work: ${conditionLabel(property.condition).toLowerCase()}.`,
    scopeLine,
    `Materials & palette: ${directive.materials}; ${directive.palette}.`,
    LIGHTING_DIRECTIVE,
    allExterior ? CAMERA_EXTERIOR : CAMERA_INTERIOR,
    REALISM_DIRECTIVE,
    "Constraints: keep wall, window and door positions and the overall floor plan unchanged — renovate finishes, fixtures and surfaces only.",
  ].join("\n");

  return {
    title: `Renovation render — ${style} · ${property.address.line1}`,
    mode,
    style,
    basePhoto,
    prompt,
    negativePrompt: NEGATIVE_PROMPT,
    params: {
      aspectRatio: "3:2",
      guidance: basePhoto
        ? "CFG 6–7.5 · image-to-image from the base photo at 0.5–0.65 strength — enough change to show the renovation, layout preserved"
        : "CFG 6–7.5 · text-to-image (no base photo available)",
    },
    // Only attach the ARV math when scopes actually priced out — never a $0 line.
    arvContext:
      estimate.lineItems.length > 0
        ? { scopeLabels: labels, midCost: estimate.mid, arv: estimate.arv }
        : undefined,
  };
}

/** True when a live image-generation endpoint is configured. */
export function studioProviderConfigured(): boolean {
  return Boolean(process.env.STUDIO_IMAGE_API_URL && process.env.STUDIO_IMAGE_API_KEY);
}

/**
 * Run the brief against the configured provider, or return the brief itself
 * when no provider is configured / the call fails. NEVER fakes an image:
 * the only way to get `imageUrl` back is a real provider response.
 */
export async function generateRender(
  brief: RenderBrief,
  photoUrl?: string,
): Promise<{ imageUrl: string } | { brief: RenderBrief; configured: false }> {
  if (!studioProviderConfigured()) return { brief, configured: false };

  const url = process.env.STUDIO_IMAGE_API_URL as string;
  const key = process.env.STUDIO_IMAGE_API_KEY as string;
  const image = photoUrl ?? brief.basePhoto;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt: brief.prompt,
        negative_prompt: brief.negativePrompt,
        ...(image ? { image_url: image } : {}),
        aspect_ratio: brief.params.aspectRatio,
      }),
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`[studio] provider HTTP ${res.status} — degrading to brief-only`);
      return { brief, configured: false };
    }
    const data = (await res.json()) as { image_url?: unknown };
    const imageUrl = typeof data.image_url === "string" ? data.image_url : "";
    if (!/^https?:\/\//i.test(imageUrl)) {
      console.error("[studio] provider returned no usable image_url — degrading to brief-only");
      return { brief, configured: false };
    }
    return { imageUrl };
  } catch (e) {
    console.error("[studio] provider call failed — degrading to brief-only:", e);
    return { brief, configured: false };
  }
}
