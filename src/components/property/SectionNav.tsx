"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface NavItem {
  id: string;
  label: string;
  icon?: ReactNode;
}

/**
 * Sticky in-page navigation with a scroll-spy active indicator.
 * Anchors are plain hash links so it degrades gracefully without JS.
 */
export function SectionNav({ items }: { items: NavItem[] }) {
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const sections = items
      .map((i) => document.getElementById(i.id))
      .filter((el): el is HTMLElement => el !== null);
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.25, 0.5, 1] },
    );

    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [items]);

  return (
    <nav
      aria-label="Property sections"
      className="sticky top-20 z-30 -mx-5 mb-8 overflow-x-auto px-5 sm:mx-0 sm:px-0"
    >
      <ul className="flex gap-1 rounded-2xl glass p-1.5">
        {items.map((item) => {
          const selected = item.id === active;
          return (
            <li key={item.id} className="shrink-0">
              <a
                href={`#${item.id}`}
                aria-current={selected ? "location" : undefined}
                className={cn(
                  "relative inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors",
                  selected ? "text-ink-950" : "text-muted hover:text-paper",
                )}
              >
                {selected && (
                  <span className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-teal-400 to-azure-400" />
                )}
                {item.icon}
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
