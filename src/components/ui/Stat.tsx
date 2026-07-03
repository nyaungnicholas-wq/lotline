import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "default" | "teal" | "gain" | "warn" | "risk";

const valueTone: Record<Tone, string> = {
  default: "text-paper",
  teal: "text-teal-300",
  gain: "text-gain",
  warn: "text-warn",
  risk: "text-risk",
};

/** Label / big value / optional hint. Value is tabular. */
export function Stat({
  label,
  value,
  hint,
  tone = "default",
  icon,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-faint">
        {icon}
        {label}
      </div>
      <div className={cn("font-display text-2xl font-semibold tnum sm:text-[1.75rem]", valueTone[tone])}>
        {value}
      </div>
      {hint && <div className="text-sm text-muted">{hint}</div>}
    </div>
  );
}
