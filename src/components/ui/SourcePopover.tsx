"use client";

import { useState, useRef, useEffect, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import type { SourceRef, FieldSource, ConfidenceSignal } from "@/lib/types";
import { toneForSource, type AuditInput } from "@/lib/analysis/provenance";
import { Badge } from "@/components/ui/Badge";
import { longDate } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * Tap-to-source affordance — the product's honest edge over a black box. Wraps
 * ANY number in a subtle dotted-underline button; tapping reveals where the
 * number came from, an optional confidence bucket with its reasons, and an
 * optional "audit inputs" list (the exact figures that produced a derived
 * number). The panel is portalled to <body> and fixed-positioned so it escapes
 * the comps table's horizontal scroll container and any transformed ancestor.
 */

const CONF_TONE = { high: "gain", moderate: "warn", low: "risk" } as const;

export function SourcePopover({
  children,
  source,
  confidence,
  inputs,
  label,
  className,
}: {
  children: ReactNode;
  source: SourceRef | FieldSource;
  confidence?: ConfidenceSignal;
  inputs?: AuditInput[];
  /** accessible name for the trigger, e.g. "Property score" */
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => setMounted(true), []);

  function place() {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = 288; // matches w-72 panel
    let left = r.left;
    left = Math.min(left, window.innerWidth - width - 12);
    left = Math.max(12, left);
    setCoords({ top: r.bottom + 8, left });
  }

  function toggle() {
    if (!open) place();
    setOpen((v) => !v);
  }

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (
        popRef.current?.contains(e.target as Node) ||
        triggerRef.current?.contains(e.target as Node)
      )
        return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onScrollResize() {
      // Fixed coords go stale on scroll/resize — simplest correct behavior is
      // to close rather than chase the trigger.
      setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScrollResize, true);
    window.addEventListener("resize", onScrollResize);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScrollResize, true);
      window.removeEventListener("resize", onScrollResize);
    };
  }, [open]);

  const tone = toneForSource(source.source);
  const detail = "detail" in source ? source.detail : undefined;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label ? `${label} — tap to see the source` : "Tap to see the source"}
        className={cn(
          "group inline-flex items-center gap-1 rounded underline decoration-dotted decoration-white/25 underline-offset-4 outline-none transition-colors hover:decoration-teal-300 focus-visible:decoration-teal-300",
          className,
        )}
      >
        {children}
        <Info
          className="h-3 w-3 shrink-0 text-faint transition-colors group-hover:text-teal-300"
          aria-hidden
        />
      </button>

      {mounted && open && coords
        ? createPortal(
            <div
              ref={popRef}
              role="dialog"
              aria-labelledby={titleId}
              style={{ position: "fixed", top: coords.top, left: coords.left, width: 288 }}
              className="z-[100] rounded-xl border border-white/12 bg-ink-900/95 p-4 text-left shadow-[0_20px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  id={titleId}
                  className="text-xs font-semibold uppercase tracking-wider text-faint"
                >
                  {label ?? "Source"}
                </span>
                <Badge tone={tone}>{source.label}</Badge>
              </div>

              {detail && <p className="mt-2 text-sm leading-relaxed text-muted">{detail}</p>}
              {"at" in source && source.at && (
                <p className="mt-1 text-xs text-faint">As of {longDate(source.at)}</p>
              )}

              {confidence && (
                <div className="mt-3 border-t border-white/8 pt-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-faint">
                      Confidence
                    </span>
                    <Badge tone={CONF_TONE[confidence.level]} className="capitalize">
                      {confidence.level}
                    </Badge>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {confidence.reasons.map((r, i) => (
                      <li key={i} className="text-xs leading-relaxed text-muted">
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {inputs && inputs.length > 0 && (
                <div className="mt-3 border-t border-white/8 pt-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-faint">
                    Audit inputs
                  </span>
                  <dl className="mt-2 space-y-2">
                    {inputs.map((inp, i) => (
                      <div key={i}>
                        <div className="flex items-baseline justify-between gap-3 text-xs">
                          <dt className="text-muted">{inp.label}</dt>
                          <dd className="tnum font-medium text-paper">{inp.value}</dd>
                        </div>
                        {inp.note && (
                          <p className="mt-0.5 text-[11px] leading-relaxed text-faint">{inp.note}</p>
                        )}
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
