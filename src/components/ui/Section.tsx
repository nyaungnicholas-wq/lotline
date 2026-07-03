import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Reveal } from "@/components/motion/Reveal";

/** Page-section scaffold with an optional eyebrow + heading. */
export function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
  className,
  containerClassName,
  center = false,
}: {
  id?: string;
  eyebrow?: ReactNode;
  title?: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
  className?: string;
  containerClassName?: string;
  center?: boolean;
}) {
  return (
    <section id={id} className={cn("relative py-20 sm:py-28", className)}>
      <div className={cn("mx-auto w-full max-w-7xl px-5 sm:px-8", containerClassName)}>
        {(eyebrow || title || intro) && (
          <Reveal>
            <div className={cn("mb-12 max-w-2xl", center && "mx-auto text-center")}>
              {eyebrow && (
                <div
                  className={cn(
                    "mb-4 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-teal-400",
                  )}
                >
                  {eyebrow}
                </div>
              )}
              {title && (
                <h2 className="text-balance text-4xl font-semibold sm:text-5xl">{title}</h2>
              )}
              {intro && <p className="mt-5 text-lg leading-relaxed text-muted">{intro}</p>}
            </div>
          </Reveal>
        )}
        {children}
      </div>
    </section>
  );
}
