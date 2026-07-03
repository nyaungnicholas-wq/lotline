import Link from "next/link";
import { cn } from "@/lib/cn";

/** Lotline wordmark — a contour "lot line" tracing into the L. */
export function Logo({ className, href = "/" }: { className?: string; href?: string | null }) {
  const mark = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden className="shrink-0">
        <rect x="1" y="1" width="24" height="24" rx="7" fill="url(#lg-fill)" />
        <path
          d="M6 18.5 L11 8 L14.5 15 L20 6.5"
          stroke="white"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <circle cx="20" cy="6.5" r="2" fill="white" />
        <defs>
          <linearGradient id="lg-fill" x1="1" y1="1" x2="25" y2="25" gradientUnits="userSpaceOnUse">
            <stop stopColor="#14B8A6" />
            <stop offset="1" stopColor="#0EA5E9" />
          </linearGradient>
        </defs>
      </svg>
      <span className="font-display text-[1.35rem] font-semibold tracking-tight text-paper">
        Lotline
      </span>
    </span>
  );

  if (href === null) return mark;
  return (
    <Link href={href} aria-label="Lotline home" className="inline-flex">
      {mark}
    </Link>
  );
}
