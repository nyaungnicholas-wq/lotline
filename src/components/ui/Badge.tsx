import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "teal" | "azure" | "gain" | "warn" | "risk" | "gold";

const tones: Record<Tone, string> = {
  neutral: "bg-white/5 text-muted border-white/10",
  teal: "bg-teal-500/12 text-teal-300 border-teal-500/25",
  azure: "bg-azure-500/12 text-azure-300 border-azure-500/25",
  gain: "bg-gain/12 text-gain border-gain/25",
  warn: "bg-warn/12 text-warn border-warn/25",
  risk: "bg-risk/12 text-risk border-risk/25",
  gold: "bg-gold/12 text-gold border-gold/25",
};

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
