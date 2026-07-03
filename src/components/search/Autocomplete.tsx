"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, Search, X } from "lucide-react";
import type { PlaceSuggestion } from "@/lib/types";
import { cn } from "@/lib/cn";

interface PlacesResponse {
  suggestions: PlaceSuggestion[];
  source: "google" | "demo";
}

/**
 * Address search box with debounced live autocomplete against /api/places.
 * Selecting a suggestion that resolves to a known property routes straight to
 * its analysis page; otherwise it lifts the typed query up via onPickQuery.
 * Fully keyboard accessible (combobox + listbox roles, arrow/enter/escape).
 */
export function Autocomplete({
  defaultValue = "",
  onPickQuery,
  placeholder = "Search an address, city, or neighborhood",
  className,
  addressLookup = false,
}: {
  defaultValue?: string;
  /** Called when the user submits free text (Enter or a no-property suggestion). */
  onPickQuery?: (query: string) => void;
  placeholder?: string;
  className?: string;
  /** When true, selecting a real address opens its live property page. */
  addressLookup?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [source, setSource] = useState<"google" | "demo" | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);

  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastQueryRef = useRef("");

  // The parent remounts this component (via `key`) when the URL-driven query
  // changes externally, so `defaultValue` seeds state once on mount — no
  // in-render syncing required.

  const runFetch = useCallback(async (q: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`places ${res.status}`);
      const data: PlacesResponse = await res.json();
      // Ignore stale responses if the query changed while in-flight.
      if (lastQueryRef.current !== q) return;
      setSuggestions(data.suggestions ?? []);
      setSource(data.source ?? null);
      setActive(-1);
      setOpen(true);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setSuggestions([]);
      setSource(null);
      setOpen(true);
    } finally {
      if (lastQueryRef.current === q) setLoading(false);
    }
  }, []);

  function onChange(next: string) {
    setValue(next);
    lastQueryRef.current = next.trim();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = next.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSource(null);
      setOpen(false);
      setLoading(false);
      abortRef.current?.abort();
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(() => runFetch(trimmed), 220);
  }

  // Cleanup timers/requests on unmount.
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  // Close on outside click.
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function selectSuggestion(s: PlaceSuggestion) {
    setOpen(false);
    // Only route on an id matching the expected format (defense-in-depth).
    if (s.propertyId && /^[a-z0-9-]+$/i.test(s.propertyId)) {
      router.push(`/property/${encodeURIComponent(s.propertyId)}`);
      return;
    }
    // Real address from Google (no demo propertyId): when live lookups are on,
    // open that address's property page; otherwise lift the text as a query.
    // Require a street number (a digit) so a bare city/area doesn't burn a lookup.
    if (addressLookup && s.primary && /\d/.test(s.primary)) {
      const full = [s.primary, s.secondary]
        .filter(Boolean)
        .join(", ")
        .replace(/,?\s*USA$/i, "")
        .trim();
      router.push(`/property/${encodeURIComponent(full)}`);
      return;
    }
    const text = s.primary || value;
    setValue(text);
    onPickQuery?.(text);
  }

  function submitQuery() {
    const trimmed = value.trim();
    setOpen(false);
    if (active >= 0 && active < suggestions.length) {
      selectSuggestion(suggestions[active]);
      return;
    }
    if (trimmed) onPickQuery?.(trimmed);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open && suggestions.length) {
        setOpen(true);
        return;
      }
      setActive((i) => (suggestions.length ? (i + 1) % suggestions.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) =>
        suggestions.length ? (i <= 0 ? suggestions.length - 1 : i - 1) : -1,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      submitQuery();
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  function clear() {
    setValue("");
    setSuggestions([]);
    setSource(null);
    setOpen(false);
    setLoading(false);
    lastQueryRef.current = "";
    abortRef.current?.abort();
    onPickQuery?.("");
  }

  const showDropdown = open && (suggestions.length > 0 || (!loading && value.trim().length >= 2));
  const activeId = active >= 0 ? `${listboxId}-opt-${active}` : undefined;

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-ink-850 px-4 transition-colors focus-within:border-teal-500/60 focus-within:glow-teal">
        <Search className="h-5 w-5 shrink-0 text-teal-300" aria-hidden />
        <input
          type="text"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-label="Search properties by address, city, or neighborhood"
          autoComplete="off"
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => {
            if (suggestions.length) setOpen(true);
          }}
          className="h-12 w-full bg-transparent text-paper outline-none placeholder:text-faint sm:h-14 sm:text-lg"
        />
        {loading && (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-faint" aria-hidden />
        )}
        {value && !loading && (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear search"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-white/5 hover:text-paper"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-40 overflow-hidden rounded-2xl glass-strong shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)]">
          {suggestions.length > 0 ? (
            <ul role="listbox" id={listboxId} aria-label="Address suggestions" className="max-h-80 overflow-y-auto py-1.5">
              {suggestions.map((s, i) => {
                const isActive = i === active;
                return (
                  <li
                    key={s.id}
                    id={`${listboxId}-opt-${i}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => {
                      // Prevent input blur before the click registers.
                      e.preventDefault();
                      selectSuggestion(s);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors",
                      isActive ? "bg-teal-500/12" : "hover:bg-white/5",
                    )}
                  >
                    <MapPin
                      className={cn(
                        "h-4 w-4 shrink-0",
                        s.propertyId ? "text-teal-300" : "text-faint",
                      )}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-paper">
                        {s.primary}
                      </span>
                      {s.secondary && (
                        <span className="block truncate text-xs text-muted">{s.secondary}</span>
                      )}
                    </span>
                    {s.propertyId && (
                      <span className="ml-auto shrink-0 rounded-full bg-teal-500/12 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-teal-300">
                        In dataset
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="px-4 py-4 text-sm text-muted">
              No matches for &ldquo;{value.trim()}&rdquo;. Try a city or neighborhood.
            </div>
          )}

          {source === "demo" && (
            <div className="border-t border-white/8 px-4 py-2 text-[0.7rem] text-faint">
              Demo suggestions — drawn from the synthetic dataset, not Google Places.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
