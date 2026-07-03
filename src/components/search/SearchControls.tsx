"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpDown, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Autocomplete } from "./Autocomplete";
import { Segmented, Slider } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { compactCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";

const TYPE_OPTIONS = [
  { value: "", label: "Any type" },
  { value: "single_family", label: "House" },
  { value: "condo", label: "Condo" },
  { value: "townhouse", label: "Townhome" },
  { value: "multi_family", label: "Multi" },
  { value: "land", label: "Land" },
] as const;

const STATUS_OPTIONS = [
  { value: "", label: "Any status" },
  { value: "for_sale", label: "For sale" },
  { value: "pending", label: "Pending" },
  { value: "sold", label: "Sold" },
  { value: "off_market", label: "Off market" },
] as const;

const BEDS_OPTIONS = [
  { value: "0", label: "Any" },
  { value: "2", label: "2+" },
  { value: "3", label: "3+" },
  { value: "4", label: "4+" },
  { value: "5", label: "5+" },
] as const;

const SORT_OPTIONS = [
  { value: "relevance", label: "Relevance" },
  { value: "price_asc", label: "Price ↑" },
  { value: "price_desc", label: "Price ↓" },
  { value: "ppsf_desc", label: "$/sqft ↓" },
  { value: "psf_asc", label: "$/sqft ↑" },
  { value: "newest", label: "Newest" },
] as const;

const PRICE_FLOOR = 0;
const PRICE_CEIL = 5_000_000;
const PRICE_STEP = 50_000;

export interface SearchControlsValues {
  query: string;
  type: string;
  status: string;
  minBeds: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
}

/**
 * Glass control bar for the search page. Every change is written to the URL so
 * the server component re-runs the provider query. Filter values are derived
 * straight from the URL (`initial`) — there is no duplicated local filter state
 * to fall out of sync. The address box debounces typing; the price sliders keep
 * their own short-lived drag state inside an isolated, URL-keyed child.
 */
export function SearchControls({
  initial,
  addressLookup = false,
}: {
  initial: SearchControlsValues;
  addressLookup?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushParams = useCallback(
    (patch: Record<string, string | number | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, raw] of Object.entries(patch)) {
        const value = raw === null ? "" : String(raw);
        if (
          value === "" ||
          value === "0" ||
          (key === "sort" && value === "relevance") ||
          (key === "minPrice" && Number(value) <= PRICE_FLOOR) ||
          (key === "maxPrice" && Number(value) >= PRICE_CEIL)
        ) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      const qs = next.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const onQuery = useCallback(
    (value: string) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        pushParams({ query: value.trim() });
      }, 300);
    },
    [pushParams],
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function reset() {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    router.push(pathname, { scroll: false });
  }

  const minBeds = initial.minBeds || "0";
  const sort = initial.sort || "relevance";
  const minPriceNum = Number(initial.minPrice) || PRICE_FLOOR;
  const maxPriceNum = Number(initial.maxPrice) || PRICE_CEIL;

  const hasFilters =
    Boolean(initial.query) ||
    Boolean(initial.type) ||
    Boolean(initial.status) ||
    minBeds !== "0" ||
    sort !== "relevance" ||
    minPriceNum > PRICE_FLOOR ||
    maxPriceNum < PRICE_CEIL;

  return (
    <div className="rounded-3xl glass-strong p-4 sm:p-6">
      <Autocomplete
        key={`q-${initial.query}`}
        defaultValue={initial.query}
        onPickQuery={onQuery}
        addressLookup={addressLookup}
        className="w-full"
      />

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_auto] lg:items-start">
        <div className="space-y-4">
          <FilterRow icon={<SlidersHorizontal className="h-3.5 w-3.5" />} label="Type">
            <Segmented
              ariaLabel="Property type"
              options={[...TYPE_OPTIONS]}
              value={initial.type}
              onChange={(v) => pushParams({ type: v })}
              className="flex-wrap"
            />
          </FilterRow>

          <FilterRow label="Status">
            <Segmented
              ariaLabel="Listing status"
              options={[...STATUS_OPTIONS]}
              value={initial.status}
              onChange={(v) => pushParams({ status: v })}
              className="flex-wrap"
            />
          </FilterRow>

          <FilterRow label="Beds">
            <Segmented
              ariaLabel="Minimum bedrooms"
              options={[...BEDS_OPTIONS]}
              value={minBeds}
              onChange={(v) => pushParams({ minBeds: v })}
              className="flex-wrap"
            />
          </FilterRow>

          <FilterRow icon={<ArrowUpDown className="h-3.5 w-3.5" />} label="Sort">
            <Segmented
              ariaLabel="Sort results by"
              options={[...SORT_OPTIONS]}
              value={sort}
              onChange={(v) => pushParams({ sort: v })}
              className="flex-wrap"
            />
          </FilterRow>
        </div>

        <div className="w-full space-y-4 rounded-2xl border border-white/8 bg-ink-900/40 p-4 lg:w-72">
          <PriceSliders
            key={`p-${minPriceNum}-${maxPriceNum}`}
            initialMin={minPriceNum}
            initialMax={maxPriceNum}
            onCommit={pushParams}
          />
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={reset} className="w-full">
              <RotateCcw className="h-4 w-4" />
              Reset filters
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Price range sliders. Holds local state so dragging feels smooth, and pushes
 * the committed value to the URL on a short debounce. The parent keys this on
 * the URL price values, so external changes (back/forward, reset) remount it
 * with fresh defaults — no in-render syncing needed.
 */
function PriceSliders({
  initialMin,
  initialMax,
  onCommit,
}: {
  initialMin: number;
  initialMax: number;
  onCommit: (patch: Record<string, number>) => void;
}) {
  const [min, setMin] = useState(initialMin);
  const [max, setMax] = useState(initialMax);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function commit(patch: Record<string, number>) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => onCommit(patch), 300);
  }

  function onMin(v: number) {
    const lo = Math.min(v, max);
    setMin(lo);
    commit({ minPrice: lo });
  }
  function onMax(v: number) {
    const hi = Math.max(v, min);
    setMax(hi);
    commit({ maxPrice: hi });
  }

  return (
    <>
      <Slider
        label="Min price"
        value={min}
        display={min <= PRICE_FLOOR ? "No min" : compactCurrency(min)}
        min={PRICE_FLOOR}
        max={PRICE_CEIL}
        step={PRICE_STEP}
        onChange={onMin}
      />
      <Slider
        label="Max price"
        value={max}
        display={max >= PRICE_CEIL ? "No max" : compactCurrency(max)}
        min={PRICE_FLOOR}
        max={PRICE_CEIL}
        step={PRICE_STEP}
        onChange={onMax}
      />
    </>
  );
}

function FilterRow({
  icon,
  label,
  children,
}: {
  icon?: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
      <span
        className={cn(
          "flex w-20 shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-faint",
        )}
      >
        {icon}
        {label}
      </span>
      <div className="flex flex-1 flex-wrap gap-1.5">{children}</div>
    </div>
  );
}
