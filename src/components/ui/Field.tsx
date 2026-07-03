"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export function FieldLabel({
  label,
  value,
  htmlFor,
  hint,
}: {
  label: ReactNode;
  value?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
}) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="text-sm font-medium text-muted">
        {label}
        {hint && <span className="ml-1.5 text-xs text-faint">{hint}</span>}
      </label>
      {value !== undefined && (
        <span className="font-mono tnum text-sm font-semibold text-paper">{value}</span>
      )}
    </div>
  );
}

/** Styled range slider with a label/value row. */
export function Slider({
  label,
  value,
  display,
  min,
  max,
  step = 1,
  onChange,
  hint,
}: {
  label: ReactNode;
  value: number;
  display: ReactNode;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
  hint?: ReactNode;
}) {
  const id = useId();
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <div>
      <FieldLabel label={label} value={display} htmlFor={id} hint={hint} />
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="lot-range w-full"
        style={{
          background: `linear-gradient(90deg, var(--color-teal-500) 0%, var(--color-azure-500) ${pct}%, var(--color-ink-700) ${pct}%, var(--color-ink-700) 100%)`,
        }}
      />
    </div>
  );
}

export function NumberInput({
  label,
  value,
  onChange,
  prefix,
  suffix,
  min,
  max,
  step = 1,
  className,
}: {
  label: ReactNode;
  value: number;
  onChange: (n: number) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <FieldLabel label={label} htmlFor={id} />
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-ink-850 px-3 transition-colors focus-within:border-teal-500/50">
        {prefix && <span className="text-sm text-faint">{prefix}</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={Number.isFinite(value) ? value : ""}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-11 w-full bg-transparent font-mono tnum text-paper outline-none placeholder:text-faint"
        />
        {suffix && <span className="text-sm text-faint">{suffix}</span>}
      </div>
    </div>
  );
}

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  ariaLabel,
  ariaLabelledby,
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
  ariaLabel?: string;
  ariaLabelledby?: string;
}) {
  return (
    <div
      className={cn("inline-flex rounded-xl glass p-1", className)}
      role="group"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledby}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              "rounded-lg px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer min-h-[40px]",
              selected ? "bg-gradient-to-r from-teal-400 to-azure-400 text-ink-950" : "text-muted hover:text-paper",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
