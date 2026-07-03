"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface TabItem {
  id: string;
  label: ReactNode;
  icon?: ReactNode;
  content: ReactNode;
}

/** Accessible tab strip with a sliding underline. */
export function Tabs({ items, initial }: { items: TabItem[]; initial?: string }) {
  const [active, setActive] = useState(initial ?? items[0]?.id);
  const groupId = useId();

  return (
    <div>
      <div
        role="tablist"
        aria-label="Sections"
        className="flex gap-1 overflow-x-auto rounded-2xl glass p-1.5"
        onKeyDown={(e) => {
          const idx = items.findIndex((t) => t.id === active);
          if (idx < 0) return;
          let next = idx;
          if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % items.length;
          else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + items.length) % items.length;
          else if (e.key === "Home") next = 0;
          else if (e.key === "End") next = items.length - 1;
          else return;
          e.preventDefault();
          const nextId = items[next].id;
          setActive(nextId);
          document.getElementById(`${groupId}-${nextId}`)?.focus();
        }}
      >
        {items.map((t) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              role="tab"
              id={`${groupId}-${t.id}`}
              aria-selected={selected}
              aria-controls={`${groupId}-${t.id}-panel`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(t.id)}
              className={cn(
                "relative inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors min-h-[44px] cursor-pointer",
                selected ? "text-ink-950" : "text-muted hover:text-paper",
              )}
            >
              {selected && (
                <span className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-teal-400 to-azure-400" />
              )}
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      {items.map((t) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`${groupId}-${t.id}-panel`}
          aria-labelledby={`${groupId}-${t.id}`}
          hidden={t.id !== active}
          className="pt-6"
        >
          {t.id === active && t.content}
        </div>
      ))}
    </div>
  );
}
