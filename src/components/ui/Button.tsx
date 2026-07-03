import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-all duration-200 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap";

const variants: Record<Variant, string> = {
  primary:
    "bg-gradient-to-r from-teal-500 to-azure-500 text-ink-950 font-semibold hover:from-teal-400 hover:to-azure-400 shadow-[0_10px_40px_-12px_rgba(20,184,166,0.6)] hover:shadow-[0_14px_48px_-12px_rgba(14,165,233,0.7)]",
  secondary:
    "glass text-paper hover:border-[var(--line-strong)] hover:bg-ink-700/40",
  ghost: "text-muted hover:text-paper hover:bg-white/5",
  danger: "bg-risk/90 text-ink-950 font-semibold hover:bg-risk",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-sm min-h-[44px]",
  md: "h-11 px-6 text-[0.95rem]",
  lg: "h-13 px-8 text-base min-h-[44px]",
};

interface CommonProps {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
}

type ButtonProps = CommonProps &
  React.ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };
type AnchorProps = CommonProps & { href: string } & Omit<
    React.AnchorHTMLAttributes<HTMLAnchorElement>,
    "href"
  >;

export function Button(props: ButtonProps | AnchorProps) {
  const { variant = "primary", size = "md", className, children } = props;
  const classes = cn(base, variants[variant], sizes[size], className);

  if ("href" in props && props.href !== undefined) {
    const { href, variant: _v, size: _s, className: _c, children: _ch, ...rest } = props as AnchorProps;
    void _v; void _s; void _c; void _ch;
    return (
      <Link href={href} className={classes} {...rest}>
        {children}
      </Link>
    );
  }

  const { variant: _v, size: _s, className: _c, children: _ch, ...rest } = props as ButtonProps;
  void _v; void _s; void _c; void _ch;
  return (
    <button className={classes} {...rest}>
      {children}
    </button>
  );
}
