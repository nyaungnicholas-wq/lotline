"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ImageOff, KeyRound, Loader2, Wand2 } from "lucide-react";
import type { Property } from "@/lib/types";
import type { RenderBrief } from "@/lib/ai/studio";
import { REMODEL_SCOPES, defaultScopesFor } from "@/lib/analysis/remodel";
import { compactCurrency } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Field";
import { cn } from "@/lib/cn";

/**
 * Studio panel — virtual staging + renovation "after" renders.
 *
 * Keyless mode (the default): the server composes a production-ready RENDER
 * BRIEF (exact prompt + parameters) shown here with copy buttons, so the user
 * can run it in any image tool. With STUDIO_IMAGE_API_URL/KEY configured the
 * same request returns a real generated image. A fabricated image is never
 * shown — either it's a real provider render, or it's the brief.
 */

type StudioMode = "staging" | "renovation";

/** Mirror of STUDIO_STYLES in src/lib/ai/studio.ts (server-only, so the list
 *  can't be value-imported here — keep the two in sync). */
const STYLES = [
  "Modern farmhouse",
  "Scandinavian minimal",
  "Warm contemporary",
  "Japandi",
  "Mid-century modern",
  "Coastal",
];

interface StudioResponse {
  imageUrl?: string;
  brief?: RenderBrief;
  configured?: boolean;
  providerConfigured?: boolean;
  error?: string;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      // Clipboard API blocked — fall through to the textarea fallback.
    }
    if (!ok) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      document.body.removeChild(ta);
    }
    if (!ok) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-live="polite"
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
        copied
          ? "border-teal-500/30 bg-teal-500/12 text-teal-300"
          : "border-white/10 bg-white/[0.03] text-muted hover:text-paper",
      )}
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {copied ? "Copied" : label}
    </button>
  );
}

export function StudioPanel({ property }: { property: Property }) {
  const photos = property.photos ?? [];
  const [mode, setMode] = useState<StudioMode>("staging");
  const [style, setStyle] = useState<string>(STYLES[0]);
  const [scopeIds, setScopeIds] = useState<string[]>(() => defaultScopesFor(property));
  const [photoIndex, setPhotoIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StudioResponse | null>(null);

  const toggleScope = (id: string) =>
    setScopeIds((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: property.id,
          mode,
          style,
          ...(mode === "renovation" ? { scopeIds } : {}),
          ...(photos.length > 0 ? { photoIndex } : {}),
        }),
      });
      const data = (await res.json()) as StudioResponse;
      if (data.imageUrl || data.brief) {
        setResult(data);
      } else if (data.error === "rate_limited") {
        setError("Rate limited — give it a minute before generating again.");
      } else {
        setError("Studio couldn't compose the render. Try again.");
      }
    } catch {
      setError("Couldn't reach the server — try again.");
    } finally {
      setBusy(false);
    }
  };

  const brief = result?.brief;
  const basePhoto = photos[photoIndex] ?? photos[0];

  return (
    <Card className="p-6">
      <CardHeader
        icon={<Wand2 className="h-4 w-4" aria-hidden />}
        title="Studio — staging & renovation renders"
        subtitle="Compose a render brief for any image tool, or generate live when a provider key is configured"
      />

      {/* ── controls ── */}
      <div className="mt-5 space-y-4">
        <div>
          <div id="studio-mode-label" className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
            Render type
          </div>
          <Segmented<StudioMode>
            ariaLabelledby="studio-mode-label"
            value={mode}
            onChange={setMode}
            options={[
              { value: "staging", label: "Virtual staging" },
              { value: "renovation", label: "Renovation render" },
            ]}
          />
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">Style</div>
          <div className="flex flex-wrap gap-2">
            {STYLES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === style}
                onClick={() => setStyle(s)}
                className={cn(
                  "cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                  s === style
                    ? "border-teal-500/40 bg-teal-500/12 text-teal-300"
                    : "border-white/10 bg-white/[0.03] text-muted hover:text-paper",
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {mode === "renovation" && (
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
              Remodel scopes <span className="normal-case tracking-normal">(drive the render & the ARV context)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {REMODEL_SCOPES.map((scope) => {
                const on = scopeIds.includes(scope.id);
                return (
                  <button
                    key={scope.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    title={scope.description}
                    onClick={() => toggleScope(scope.id)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm transition-colors",
                      on
                        ? "border-teal-500/40 bg-teal-500/12 text-teal-200"
                        : "border-white/10 bg-white/[0.03] text-muted hover:text-paper",
                    )}
                  >
                    {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                    {scope.label}
                  </button>
                );
              })}
            </div>
            {scopeIds.length === 0 && (
              <p className="mt-2 text-xs text-faint">
                No scopes selected — Studio falls back to this home&apos;s condition defaults.
              </p>
            )}
          </div>
        )}

        {photos.length > 0 ? (
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
              Base photo <span className="normal-case tracking-normal">(the render starts from this shot)</span>
            </div>
            <div className="flex gap-2 overflow-x-auto">
              {photos.slice(0, 6).map((url, i) => (
                <button
                  key={url}
                  type="button"
                  aria-pressed={i === photoIndex}
                  onClick={() => setPhotoIndex(i)}
                  className={cn(
                    "shrink-0 cursor-pointer overflow-hidden rounded-lg border transition-all",
                    i === photoIndex
                      ? "border-teal-400 ring-2 ring-teal-400/50"
                      : "border-white/10 opacity-70 hover:opacity-100",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- external MLS CDN photos; domains vary per feed */}
                  <img
                    src={url}
                    alt={`Listing photo ${i + 1} of ${property.address.line1}`}
                    className="h-20 w-28 object-cover"
                    loading="lazy"
                  />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-xs text-faint">
            <ImageOff className="h-3.5 w-3.5" aria-hidden />
            No listing photos on this record — Studio composes a text-to-image brief from the listed facts instead.
          </p>
        )}

        <Button onClick={generate} disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Composing…
            </>
          ) : (
            <>
              <Wand2 className="h-4 w-4" aria-hidden />
              {result ? "Regenerate" : "Generate"}
            </>
          )}
        </Button>
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-warn/25 bg-warn/[0.07] px-4 py-3 text-sm text-warn">
          {error}
        </p>
      )}

      {/* ── live render result ── */}
      {result?.imageUrl && (
        <div className="mt-6 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">AI render — illustrative, not a contractor plan</Badge>
            <Badge tone="neutral">{style}</Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <figure>
              {basePhoto ? (
                // eslint-disable-next-line @next/next/no-img-element -- external MLS CDN photo
                <img
                  src={basePhoto}
                  alt={`Before — listing photo of ${property.address.line1}`}
                  className="aspect-[3/2] w-full rounded-xl border border-white/10 object-cover"
                />
              ) : (
                <div className="grid aspect-[3/2] w-full place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-sm text-faint">
                  No base photo on record
                </div>
              )}
              <figcaption className="mt-1.5 text-xs text-faint">Before — listing photo</figcaption>
            </figure>
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element -- provider-hosted generated image; domain varies */}
              <img
                src={result.imageUrl}
                alt={`AI ${mode === "staging" ? "staging" : "renovation"} render of ${property.address.line1} — illustrative only`}
                className="aspect-[3/2] w-full rounded-xl border border-teal-500/30 object-cover"
              />
              <figcaption className="mt-1.5 text-xs text-faint">
                After — AI render ({mode === "staging" ? "virtual staging" : "renovation concept"})
              </figcaption>
            </figure>
          </div>
        </div>
      )}

      {/* ── brief-only result (no key, or provider failed) ── */}
      {!result?.imageUrl && brief && (
        <div className="mt-6 space-y-4">
          <div
            className={cn(
              "flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm leading-relaxed",
              result?.providerConfigured
                ? "border-warn/25 bg-warn/[0.07] text-warn"
                : "border-azure-500/25 bg-azure-500/[0.07] text-azure-300",
            )}
          >
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>
              {result?.providerConfigured
                ? "The configured image provider didn't return an image — here's the production-ready brief so you can run it manually."
                : "No image-generation key configured (STUDIO_IMAGE_API_URL / STUDIO_IMAGE_API_KEY) — here's the production-ready brief; paste it into your image tool (e.g. your Higgsfield account)."}
            </span>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-paper">Render brief</h4>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="teal">{brief.mode === "staging" ? "Virtual staging" : "Renovation render"}</Badge>
                <Badge tone="neutral">{brief.style}</Badge>
              </div>
            </div>
            <p className="mt-1 text-xs text-faint">{brief.title}</p>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-faint">Prompt</span>
                <CopyButton text={brief.prompt} label="Copy prompt" />
              </div>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-white/8 bg-ink-950/60 p-3 font-mono text-xs leading-relaxed text-muted">
                {brief.prompt}
              </pre>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-faint">Negative prompt</span>
                <CopyButton text={brief.negativePrompt} label="Copy" />
              </div>
              <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-white/8 bg-ink-950/60 p-3 font-mono text-xs leading-relaxed text-muted">
                {brief.negativePrompt}
              </pre>
            </div>

            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <div className="text-xs uppercase tracking-wider text-faint">Aspect ratio</div>
                <div className="mt-0.5 font-mono tnum text-paper">{brief.params.aspectRatio}</div>
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-faint">Guidance</div>
                <div className="mt-0.5 text-muted">{brief.params.guidance}</div>
              </div>
            </div>

            {brief.basePhoto && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-faint">
                    Base photo (image-to-image)
                  </span>
                  <CopyButton text={brief.basePhoto} label="Copy URL" />
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element -- external MLS CDN photo */}
                <img
                  src={brief.basePhoto}
                  alt={`Base listing photo of ${property.address.line1} for the render brief`}
                  className="h-28 w-40 rounded-lg border border-white/10 object-cover"
                  loading="lazy"
                />
              </div>
            )}

            {brief.arvContext && (
              <p className="mt-4 rounded-lg border border-teal-500/25 bg-teal-500/[0.06] px-3 py-2.5 text-sm text-teal-200">
                These scopes: {brief.arvContext.scopeLabels.join(", ")} ≈{" "}
                <span className="font-semibold tnum">{compactCurrency(brief.arvContext.midCost)}</span> → ARV{" "}
                <span className="font-semibold tnum">{compactCurrency(brief.arvContext.arv)}</span>
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
