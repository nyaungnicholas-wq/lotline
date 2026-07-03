import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

/** Infinite horizontal marquee (CSS-driven; pauses for reduced motion). */
export function Marquee({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("group relative flex overflow-hidden", className)}>
      <div className="flex min-w-full shrink-0 animate-marquee items-center gap-10 group-hover:[animation-play-state:paused]">
        {children}
      </div>
      <div
        aria-hidden
        className="flex min-w-full shrink-0 animate-marquee items-center gap-10 group-hover:[animation-play-state:paused]"
      >
        {children}
      </div>
    </div>
  );
}
