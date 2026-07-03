import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Glass surface used across the app. */
export function Card({
  children,
  className,
  glow = false,
  ring = false,
}: {
  children: ReactNode;
  className?: string;
  glow?: boolean;
  ring?: boolean;
}) {
  return (
    <div
      className={cn(
        "glass rounded-2xl",
        glow && "glow-teal",
        ring && "ring-conic",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  subtitle,
  icon,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="flex items-start gap-3">
        {icon && (
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-500/12 text-teal-300">
            {icon}
          </span>
        )}
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-paper">{title}</h3>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}
