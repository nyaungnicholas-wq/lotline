"use client";

import { useState } from "react";
import { Eye, Loader2, Check, AlertTriangle, Info, Camera, ArrowDown } from "lucide-react";
import type { Property, ConfidenceSignal } from "@/lib/types";
import type { InspectorResult } from "@/lib/ai/specialists";
import { currency, conditionLabel, number } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SourcePopover } from "@/components/ui/SourcePopover";
import { aiSource, type AuditInput } from "@/lib/analysis/provenance";
import { cn } from "@/lib/cn";

const CONF_TONE = { high: "gain", moderate: "warn", low: "risk" } as const;

/**
 * Honest confidence for a model read — an open vision model looking at listing
 * photos can mislabel condition, so we NEVER claim "high": more photos nudge it
 * toward moderate, a scripted demo is explicitly not-a-live-analysis.
 */
function visionConfidence(report: InspectorResult, modelLabel: string | null): ConfidenceSignal {
  if (report.source !== "vision") {
    return {
      level: "low",
      score: 0,
      reasons: ["Scripted demo analysis — not a live model read of real photos."],
    };
  }
  const many = report.photoCount >= 3;
  const seen =
    report.photoCount > 1
      ? `${report.photoCount} photos (stitched into one 2×2 montage)`
      : `${report.photoCount} photo`;
  return {
    level: many ? "moderate" : "low",
    score: many ? 60 : 40,
    reasons: [
      `${modelLabel ?? "Open vision model"} read ${seen}.`,
      "An open vision model can mislabel condition — treat this as an estimate, not a certified inspection.",
    ],
  };
}

/** The exact inputs behind the read — shown when you tap the condition score.
 * Honest for BOTH paths: a scripted demo never claims a model saw photos. */
function inspectorInputs(
  report: InspectorResult,
  property: Property,
  modelLabel: string | null,
): AuditInput[] {
  const live = report.source === "vision";
  return [
    {
      label: "Analysis",
      value: live
        ? `${modelLabel ?? "Open vision model"} · vision`
        : "Scripted demo — deterministic, no model call",
    },
    {
      label: "Images seen",
      value: live
        ? report.photoCount > 1
          ? `${report.photoCount} photos · one 2×2 montage`
          : `${report.photoCount} photo`
        : "None — derived from the listed condition",
    },
    {
      label: "Listed facts sent",
      value: `${property.beds} bd / ${property.baths} ba / ${number(property.sqft)} sqft · built ${property.yearBuilt}`,
    },
    { label: "Cross-check", value: report.verification.note },
  ];
}

/**
 * Inspector panel (LOTLINE_AI_VISION.md Phase 1, locked "first image power"):
 * run the photo-condition analysis, show the findings, and apply the
 * recommended scopes to the remodel estimator below with one click.
 */

const SEVERITY_META = {
  major: { tone: "risk" as const, icon: AlertTriangle },
  minor: { tone: "warn" as const, icon: AlertTriangle },
  info: { tone: "neutral" as const, icon: Info },
};

export function InspectorPanel({
  property,
  onApply,
}: {
  property: Property;
  onApply: (scopeIds: string[]) => void;
}) {
  const [report, setReport] = useState<InspectorResult | null>(null);
  const [modelLabel, setModelLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/inspector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId: property.id }),
      });
      const data = (await res.json()) as {
        report?: InspectorResult;
        modelLabel?: string;
        error?: string;
        used?: number;
        cap?: number;
      };
      if (data.report) {
        setReport(data.report);
        setModelLabel(data.modelLabel ?? null);
        setApplied(false);
      } else if (data.error === "claude_cap") {
        setError(`Claude monthly cap reached (${data.used}/${data.cap}) — the cost guard stopped further vision calls.`);
      } else if (data.error === "rate_limited") {
        setError("Rate limited — give it a few seconds.");
      } else {
        setError("The Inspector couldn't complete the analysis. Try again.");
      }
    } catch {
      setError("Couldn't reach the server — try again.");
    } finally {
      setBusy(false);
    }
  };

  const apply = () => {
    if (!report) return;
    onApply(report.recommendedScopes.map((s) => s.id));
    setApplied(true);
  };

  const photoCount = property.photos?.length ?? 0;

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Eye className="h-4 w-4" aria-hidden />}
        title="Inspector — photo condition analysis"
        subtitle={
          photoCount > 0
            ? `${photoCount} listing photo${photoCount === 1 ? "" : "s"} available for vision analysis`
            : "Synthetic demo imagery — the Inspector runs its scripted demo analysis"
        }
        action={
          <Button size="sm" variant="secondary" onClick={run} disabled={busy}>
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Reading…
              </>
            ) : report ? (
              "Re-run"
            ) : (
              <>
                <Camera className="h-4 w-4" aria-hidden />
                Run Inspector
              </>
            )}
          </Button>
        }
      />

      {photoCount > 0 && (
        <div className="mt-4 flex gap-2 overflow-x-auto">
          {(property.photos ?? []).slice(0, 6).map((url) => (
            // eslint-disable-next-line @next/next/no-img-element -- external MLS CDN photos; domains vary per feed
            <img
              key={url}
              src={url}
              alt={`Listing photo of ${property.address.line1}`}
              className="h-20 w-28 shrink-0 rounded-lg border border-white/10 object-cover"
              loading="lazy"
            />
          ))}
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl border border-warn/25 bg-warn/[0.07] px-4 py-3 text-sm text-warn">
          {error}
        </p>
      )}

      {!report && !error && (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          The Inspector reads the photos room by room — condition score, detected features,
          flagged defects — and turns what it sees into remodel scopes, so the estimator below is
          filled from evidence instead of guesses.
        </p>
      )}

      {report && (
        <div className="mt-5 space-y-5">
          {/* score + condition — the condition score is the model's read, so
              it's tap-to-source (model, images seen, facts sent, cross-check)
              and carries an honest, never-"high" confidence badge. */}
          {(() => {
            const conf = visionConfidence(report, modelLabel);
            const live = report.source === "vision";
            return (
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <div className="text-xs uppercase tracking-wider text-faint">Condition score</div>
                  <div className="font-display text-4xl font-semibold tnum text-teal-300">
                    <SourcePopover
                      label="Condition score"
                      source={aiSource(
                        live ? `${modelLabel ?? "Open vision model"} · vision` : "Scripted demo",
                        live
                          ? "The model's read of the listing photos — not a certified inspection."
                          : "Deterministic demo analysis derived from the listed condition.",
                      )}
                      confidence={conf}
                      inputs={inspectorInputs(report, property, modelLabel)}
                    >
                      {report.conditionScore}
                    </SourcePopover>
                    <span className="text-lg text-faint">/100</span>
                  </div>
                </div>
                <Badge tone={report.conditionScore >= 75 ? "gain" : report.conditionScore >= 55 ? "warn" : "risk"}>
                  {conditionLabel(report.overallCondition)}
                </Badge>
                {live ? (
                  <>
                    <Badge tone="teal">
                      {modelLabel ?? "Model"} vision · {report.photoCount}{" "}
                      {report.photoCount === 1 ? "photo" : "photos"}
                    </Badge>
                    <Badge tone={CONF_TONE[conf.level]} className="capitalize">
                      {conf.level} confidence
                    </Badge>
                  </>
                ) : (
                  <Badge tone="warn">Not a live analysis — scripted demo</Badge>
                )}
              </div>
            );
          })()}

          <p className="text-sm leading-relaxed text-muted">{report.summary}</p>

          {/* findings */}
          {report.findings.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
                Findings
              </h4>
              <ul className="space-y-1.5">
                {report.findings.map((f, i) => {
                  const meta = SEVERITY_META[f.severity] ?? SEVERITY_META.info;
                  const IconEl = meta.icon;
                  return (
                    <li key={i} className="flex items-start gap-2 text-sm text-muted">
                      <IconEl
                        className={cn(
                          "mt-0.5 h-3.5 w-3.5 shrink-0",
                          f.severity === "major" ? "text-risk" : f.severity === "minor" ? "text-warn" : "text-faint",
                        )}
                        aria-hidden
                      />
                      <span>
                        <span className="font-medium text-paper">{f.area}:</span> {f.note}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* detected features */}
          {report.detectedFeatures.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
                Detected features
              </h4>
              <div className="flex flex-wrap gap-2">
                {report.detectedFeatures.map((f) => (
                  <span
                    key={f}
                    className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-sm text-paper"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-faint">{report.verification.note}</p>

          {/* scopes → estimator */}
          <div className="rounded-xl border border-teal-500/25 bg-teal-500/[0.06] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-paper">
                  {report.recommendedScopes.length === 0
                    ? "No remodel scopes indicated"
                    : `${report.recommendedScopes.length} recommended scope${report.recommendedScopes.length === 1 ? "" : "s"} · ${currency(report.remodel.mid)} midpoint · ARV ${currency(report.remodel.arv)}`}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {report.recommendedScopes.map((s) => (
                    <span key={s.id} title={s.reason} className="rounded-md bg-teal-500/15 px-2 py-0.5 text-xs text-teal-200">
                      {s.label}
                    </span>
                  ))}
                </div>
              </div>
              <Button size="sm" onClick={apply} disabled={applied}>
                {applied ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden />
                    Applied below
                  </>
                ) : (
                  <>
                    <ArrowDown className="h-4 w-4" aria-hidden />
                    Apply to estimator
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
