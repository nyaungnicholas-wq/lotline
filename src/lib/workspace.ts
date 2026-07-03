"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { PropertySummary } from "@/lib/types";

/**
 * Workspace lib — the user's local, on-device profile and saved-property list.
 *
 * Everything here lives in localStorage (no accounts, no server copy): the
 * Concierge reads the profile to personalize answers, and the saved list is
 * the same one SavePropertyButton writes. All reads are hydration-safe (server
 * snapshot = empty) and every storage access is try/catch — private mode or
 * blocked storage degrades to "no prefs", never a crash.
 */

/* ── types ── */

export type ConciergeFocus = "homebuyer" | "investor" | "flipper";

/** Your personal deal thresholds — drive the "deal fit" verdict + Concierge. */
export interface DealCriteria {
  /** Minimum acceptable cap rate, as a percent (e.g. 6 = 6%). */
  minCapRatePct?: number;
  /** Minimum acceptable monthly cash flow, in dollars (can be negative). */
  minCashFlow?: number;
  /** Minimum acceptable Property Score (0–100). */
  minScore?: number;
}

export interface ConciergePrefs {
  /** The market the user cares about (e.g. Pasadena, CA). */
  market?: { city: string; state: string };
  /** Max purchase budget in dollars. */
  budgetMax?: number;
  /** What lens the Concierge should lead with. */
  focus?: ConciergeFocus;
  /** Free-text notes (kept short; the API re-validates). */
  notes?: string;
  /** Personal deal thresholds. */
  criteria?: DealCriteria;
}

/** A saved listing search — a metro plus optional filters (Sentinel watches these). */
export interface SavedSearch {
  city: string;
  state: string;
  maxPrice?: number;
  minBeds?: number;
}

/** Sentinel deal-watch state: what the user has already seen, per metro. */
export interface SentinelState {
  /** metroKey ("city|ST", city lowercased) → listing ids seen at last visit. */
  lastSeenListingIds: Record<string, string[]>;
  /** ISO timestamp of the last "mark seen" (≈ last visit to the briefing). */
  lastVisit?: string;
}

/** Canonical metro key used by Sentinel state (matches the listings cache). */
export function metroKey(city: string, state: string): string {
  return `${city.trim().replace(/\s+/g, " ").toLowerCase()}|${state.trim().toUpperCase().slice(0, 2)}`;
}

import { coerceBrand, type BrandProfile } from "@/lib/brand";
export type { BrandProfile } from "@/lib/brand";

/* ── storage keys (shared with SavePropertyButton) ── */

const PREFS_KEY = "lotline:concierge-prefs";
const BRAND_KEY = "lotline:brand";
const SAVED_KEY = "lotline:saved-properties";
const SEARCHES_KEY = "lotline:saved-searches";
const SENTINEL_KEY = "lotline:sentinel";

/* ── same-tab change notifications ("storage" only fires cross-tab) ── */

const listeners = new Set<() => void>();

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function emit() {
  for (const listener of listeners) listener();
}

/* ── prefs ── */

const FOCUSES: ConciergeFocus[] = ["homebuyer", "investor", "flipper"];

/** Shape-check a parsed JSON blob into ConciergePrefs (drop anything odd). */
function coercePrefs(raw: unknown): ConciergePrefs | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  const prefs: ConciergePrefs = {};
  const m = p.market as { city?: unknown; state?: unknown } | undefined;
  if (m && typeof m === "object" && typeof m.city === "string" && typeof m.state === "string" && m.city && m.state) {
    prefs.market = { city: m.city.slice(0, 40), state: m.state.slice(0, 2).toUpperCase() };
  }
  if (typeof p.budgetMax === "number" && Number.isFinite(p.budgetMax) && p.budgetMax > 0) {
    prefs.budgetMax = p.budgetMax;
  }
  if (typeof p.focus === "string" && (FOCUSES as string[]).includes(p.focus)) {
    prefs.focus = p.focus as ConciergeFocus;
  }
  if (typeof p.notes === "string" && p.notes.trim()) prefs.notes = p.notes.slice(0, 200);
  const c = p.criteria as Record<string, unknown> | undefined;
  if (c && typeof c === "object" && !Array.isArray(c)) {
    const crit: DealCriteria = {};
    const capNum = Number(c.minCapRatePct);
    if (Number.isFinite(capNum) && capNum > 0 && capNum <= 30) crit.minCapRatePct = capNum;
    const cfNum = Number(c.minCashFlow);
    if (Number.isFinite(cfNum) && cfNum >= -1e5 && cfNum <= 1e6) crit.minCashFlow = Math.round(cfNum);
    const scNum = Number(c.minScore);
    if (Number.isFinite(scNum) && scNum >= 0 && scNum <= 100) crit.minScore = Math.round(scNum);
    if (Object.keys(crit).length > 0) prefs.criteria = crit;
  }
  return Object.keys(prefs).length > 0 ? prefs : null;
}

/** Read the saved Concierge profile. Client-only; null when unset/blocked. */
export function getPrefs(): ConciergePrefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    return raw ? coercePrefs(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

/** Save (or clear, with `{}`/null-ish fields) the Concierge profile. */
export function setPrefs(prefs: ConciergePrefs): void {
  if (typeof window === "undefined") return;
  try {
    const next = coercePrefs(prefs);
    if (next) window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(PREFS_KEY);
  } catch {
    // Storage full or blocked — saving is best-effort, never throws into React.
  }
  emit();
}

/* ── brand profile (client-facing report branding) ── */

export function getBrand(): BrandProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BRAND_KEY);
    return raw ? coerceBrand(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function setBrand(brand: BrandProfile): void {
  if (typeof window === "undefined") return;
  try {
    const next = coerceBrand(brand);
    if (next) window.localStorage.setItem(BRAND_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(BRAND_KEY);
  } catch {
    /* best-effort */
  }
  emit();
}

// encode/decode live in @/lib/brand (server-safe); re-export for convenience.
export { encodeBrand, decodeBrand } from "@/lib/brand";

export function useBrand(): BrandProfile | null {
  const raw = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage.getItem(BRAND_KEY);
      } catch {
        return null;
      }
    }, []),
    () => null,
  );
  return raw ? coerceBrand(JSON.parse(raw)) : null;
}

/* ── saved searches ── */

/** Shape-check a parsed JSON blob into SavedSearch[] (drop anything odd). */
function coerceSearches(raw: unknown): SavedSearch[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedSearch[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    if (typeof s.city !== "string" || typeof s.state !== "string" || !s.city || !s.state) continue;
    const search: SavedSearch = {
      city: s.city.slice(0, 40),
      state: s.state.slice(0, 2).toUpperCase(),
    };
    if (typeof s.maxPrice === "number" && Number.isFinite(s.maxPrice) && s.maxPrice > 0) {
      search.maxPrice = s.maxPrice;
    }
    if (typeof s.minBeds === "number" && Number.isFinite(s.minBeds) && s.minBeds > 0) {
      search.minBeds = Math.floor(s.minBeds);
    }
    out.push(search);
  }
  return out.slice(0, 20);
}

/** Read the saved searches. Client-only; empty when unset/blocked. */
export function getSavedSearches(): SavedSearch[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SEARCHES_KEY);
    return raw ? coerceSearches(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

/** Replace the saved-search list (validated; best-effort like setPrefs). */
export function setSavedSearches(searches: SavedSearch[]): void {
  if (typeof window === "undefined") return;
  try {
    const next = coerceSearches(searches);
    if (next.length > 0) window.localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(SEARCHES_KEY);
  } catch {
    // Storage full or blocked — saving is best-effort, never throws into React.
  }
  emit();
}

/** Canonical identity for a saved search — metro + the filters Sentinel
 * actually matches on (maxPrice / minBeds). Two searches with the same key are
 * the same watch. */
function searchKey(s: SavedSearch): string {
  return `${metroKey(s.city, s.state)}|max:${s.maxPrice ?? 0}|beds:${s.minBeds ?? 0}`;
}

/** Add a saved search unless an identical one already exists (Sentinel then
 * watches it automatically — it already reads saved-searches). */
export function addSavedSearch(search: SavedSearch): void {
  const list = getSavedSearches();
  const key = searchKey(search);
  if (list.some((s) => searchKey(s) === key)) return;
  setSavedSearches([...list, search]);
}

/** Whether an identical saved search is already stored. */
export function hasSavedSearch(search: SavedSearch): boolean {
  const key = searchKey(search);
  return getSavedSearches().some((s) => searchKey(s) === key);
}

/** Reactive "is this exact search being watched?" — for NotifyMatchesButton. */
export function useHasSavedSearch(search: SavedSearch): boolean {
  const key = searchKey(search);
  return useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return getSavedSearches().some((s) => searchKey(s) === key);
      } catch {
        return false;
      }
    }, [key]),
    () => false,
  );
}

/* ── saved homes (the list SavePropertyButton toggles) ── */

/** Read the saved-property list. Client-only; empty when unset/blocked. */
export function getSavedHomes(): PropertySummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as PropertySummary[]) : [];
  } catch {
    return [];
  }
}

function writeSavedHomes(list: PropertySummary[]): void {
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    // Storage full or blocked — best-effort, never throws into React.
  }
  emit();
}

/** Save/unsave a property; returns the new saved state. */
export function toggleSavedHome(summary: PropertySummary): boolean {
  if (typeof window === "undefined") return false;
  const list = getSavedHomes();
  const exists = list.some((p) => p.id === summary.id);
  writeSavedHomes(exists ? list.filter((p) => p.id !== summary.id) : [...list, summary]);
  return !exists;
}

/** Remove one saved property by id. */
export function removeSavedHome(id: string): void {
  if (typeof window === "undefined") return;
  writeSavedHomes(getSavedHomes().filter((p) => p.id !== id));
}

/** Reactive saved-state for one property id (used by SavePropertyButton). */
export function useIsSaved(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return getSavedHomes().some((p) => p.id === id);
      } catch {
        return false;
      }
    }, [id]),
    () => false,
  );
}

/* ── sentinel state (deal-watch "what have I seen") ── */

const EMPTY_SENTINEL: SentinelState = { lastSeenListingIds: {} };

/** Shape-check a parsed JSON blob into SentinelState. */
function coerceSentinel(raw: unknown): SentinelState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return EMPTY_SENTINEL;
  const s = raw as Record<string, unknown>;
  const ids: Record<string, string[]> = {};
  const rawIds = s.lastSeenListingIds;
  if (rawIds && typeof rawIds === "object" && !Array.isArray(rawIds)) {
    for (const [key, value] of Object.entries(rawIds as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        ids[key] = value.filter((v): v is string => typeof v === "string").slice(0, 200);
      }
    }
  }
  const state: SentinelState = { lastSeenListingIds: ids };
  if (typeof s.lastVisit === "string" && Number.isFinite(Date.parse(s.lastVisit))) {
    state.lastVisit = s.lastVisit;
  }
  return state;
}

/** Read the Sentinel state. Client-only; empty when unset/blocked. */
export function getSentinelState(): SentinelState {
  if (typeof window === "undefined") return EMPTY_SENTINEL;
  try {
    const raw = window.localStorage.getItem(SENTINEL_KEY);
    return raw ? coerceSentinel(JSON.parse(raw)) : EMPTY_SENTINEL;
  } catch {
    return EMPTY_SENTINEL;
  }
}

/**
 * Record the listing ids currently visible for one or more metros as "seen"
 * and stamp lastVisit = now. Merges into existing per-metro state.
 */
export function markMetrosSeen(seen: Record<string, string[]>): void {
  if (typeof window === "undefined") return;
  try {
    const current = getSentinelState();
    const next: SentinelState = {
      lastSeenListingIds: { ...current.lastSeenListingIds },
      lastVisit: new Date().toISOString(),
    };
    for (const [key, ids] of Object.entries(seen)) {
      next.lastSeenListingIds[key] = ids.slice(0, 200);
    }
    window.localStorage.setItem(SENTINEL_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked — best-effort, never throws into React.
  }
  emit();
}

/* ── hook ── */

export interface Workspace {
  prefs: ConciergePrefs | null;
  saved: PropertySummary[];
  savedSearches: SavedSearch[];
  sentinel: SentinelState;
  setPrefs: (prefs: ConciergePrefs) => void;
  setSavedSearches: (searches: SavedSearch[]) => void;
  markMetrosSeen: (seen: Record<string, string[]>) => void;
}

const EMPTY_SAVED: PropertySummary[] = [];

/**
 * Reactive view of the workspace (profile + saved properties). Hydration-safe:
 * the server snapshot is always empty, so SSR markup and the first client
 * render match; real values appear after hydration.
 */
export function useWorkspace(): Workspace {
  // Cache serialized snapshots so getSnapshot stays referentially stable
  // between store changes (useSyncExternalStore requirement).
  const prefs = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage.getItem(PREFS_KEY);
      } catch {
        return null;
      }
    }, []),
    () => null,
  );
  const saved = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage.getItem(SAVED_KEY);
      } catch {
        return null;
      }
    }, []),
    () => null,
  );
  const searches = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage.getItem(SEARCHES_KEY);
      } catch {
        return null;
      }
    }, []),
    () => null,
  );
  const sentinel = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage.getItem(SENTINEL_KEY);
      } catch {
        return null;
      }
    }, []),
    () => null,
  );
  return {
    prefs: prefs ? coercePrefsJson(prefs) : null,
    saved: saved ? parseSavedJson(saved) : EMPTY_SAVED,
    savedSearches: searches ? parseSearchesJson(searches) : EMPTY_SEARCHES,
    sentinel: sentinel ? parseSentinelJson(sentinel) : EMPTY_SENTINEL,
    setPrefs,
    setSavedSearches,
    markMetrosSeen,
  };
}

const EMPTY_SEARCHES: SavedSearch[] = [];

/* Tiny memo caches: same raw JSON string → same object identity. */
let lastPrefsRaw: string | null = null;
let lastPrefsValue: ConciergePrefs | null = null;
function coercePrefsJson(raw: string): ConciergePrefs | null {
  if (raw === lastPrefsRaw) return lastPrefsValue;
  lastPrefsRaw = raw;
  try {
    lastPrefsValue = coercePrefs(JSON.parse(raw));
  } catch {
    lastPrefsValue = null;
  }
  return lastPrefsValue;
}

let lastSavedRaw: string | null = null;
let lastSavedValue: PropertySummary[] = EMPTY_SAVED;
function parseSavedJson(raw: string): PropertySummary[] {
  if (raw === lastSavedRaw) return lastSavedValue;
  lastSavedRaw = raw;
  try {
    const parsed = JSON.parse(raw) as unknown;
    lastSavedValue = Array.isArray(parsed) ? (parsed as PropertySummary[]) : EMPTY_SAVED;
  } catch {
    lastSavedValue = EMPTY_SAVED;
  }
  return lastSavedValue;
}

let lastSearchesRaw: string | null = null;
let lastSearchesValue: SavedSearch[] = EMPTY_SEARCHES;
function parseSearchesJson(raw: string): SavedSearch[] {
  if (raw === lastSearchesRaw) return lastSearchesValue;
  lastSearchesRaw = raw;
  try {
    lastSearchesValue = coerceSearches(JSON.parse(raw));
  } catch {
    lastSearchesValue = EMPTY_SEARCHES;
  }
  return lastSearchesValue;
}

let lastSentinelRaw: string | null = null;
let lastSentinelValue: SentinelState = EMPTY_SENTINEL;
function parseSentinelJson(raw: string): SentinelState {
  if (raw === lastSentinelRaw) return lastSentinelValue;
  lastSentinelRaw = raw;
  try {
    lastSentinelValue = coerceSentinel(JSON.parse(raw));
  } catch {
    lastSentinelValue = EMPTY_SENTINEL;
  }
  return lastSentinelValue;
}
