"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import { compactCurrency, currency, number as fmtNumber, perSqft, percent } from "@/lib/format";

/** Named, serializable formatters so Server Components can use CountUp. */
export type CountFormat = "plain" | "currency" | "compact" | "number" | "psf" | "percent";

function resolveFormat(format?: CountFormat | ((n: number) => string)): (n: number) => string {
  if (typeof format === "function") return format;
  switch (format) {
    case "currency":
      return (n) => currency(n);
    case "compact":
      return (n) => compactCurrency(n);
    case "number":
      return (n) => fmtNumber(n);
    case "psf":
      return (n) => perSqft(n);
    case "percent":
      return (n) => percent(n / 100);
    case "plain":
    default:
      return (n) => Math.round(n).toLocaleString();
  }
}

/**
 * Animated number that counts up when scrolled into view. The server renders 0
 * and the client animates to `value`; suppressHydrationWarning avoids a mismatch
 * for this purely decorative effect. Numbers stay tabular for stability.
 *
 * `format` may be a function (client callers only) or a string preset
 * ("currency" | "compact" | "number" | "psf" | "percent") that is safe to pass
 * from a Server Component.
 */
export function CountUp({
  value,
  format,
  duration = 1.5,
  className,
}: {
  value: number;
  format?: CountFormat | ((n: number) => string);
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  // Fire as soon as any part enters the viewport (incl. elements already
  // visible on load) so above-the-fold stats never sit stuck at 0.
  const inView = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    // For reduced motion we render `value` directly (see `shown`) — no animation.
    if (reduced || !inView) return;
    const controls = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setDisplay(v),
    });
    return () => controls.stop();
  }, [inView, reduced, value, duration]);

  const shown = reduced ? value : display;
  const text = resolveFormat(format)(shown);
  return (
    <span ref={ref} suppressHydrationWarning className={className}>
      {text}
    </span>
  );
}
