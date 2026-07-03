"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Local profiles — the on-device precursor to real accounts.
 *
 * HONEST SCOPE (read this before wiring anything to it):
 * This is a DEVICE-LOCAL identity list, NOT cross-device sync. It stores a set
 * of named profiles + which one is "active" in this browser's localStorage.
 * There is no server, no auth, no sync — switch to another device or clear the
 * browser and these are gone. Real accounts / sync need a backend + auth, which
 * is a separate step.
 *
 * IMPORTANT — per-profile DATA ISOLATION is a FUTURE step, not done here.
 * The workspace lib (@/lib/workspace) reads fixed localStorage keys like
 * "lotline:saved-properties". Switching the active profile does NOT re-namespace
 * or swap that data — every profile currently shares the same saved homes,
 * searches, and Concierge prefs. Isolating data per profile would require a
 * workspace refactor (prefix every key by the active profile). Until that lands,
 * treat this as a labeled identity chip: it names "who is using the app" so a
 * future account layer has a seam to grow from, but it does not partition data.
 *
 * All reads are hydration-safe (server snapshot = the default profile) and every
 * storage access is guarded with typeof-window + try/catch — private mode or
 * blocked storage degrades to the default "Me" profile, never a crash.
 */

/* ── constants ── */

/** Shown when no profile has been created yet. */
export const DEFAULT_PROFILE = "Me";

const MAX_PROFILES = 12;
const MAX_NAME_LEN = 32;

/** {profiles, active} — the whole profile list + which is selected. */
const PROFILES_KEY = "lotline:profiles";

/**
 * The active profile name, stored on its OWN key so a future workspace refactor
 * can read it cheaply as a namespace prefix without parsing the full list.
 */
const ACTIVE_KEY = "lotline:active-profile";

interface ProfilesState {
  profiles: string[];
  active: string;
}

const EMPTY_STATE: ProfilesState = { profiles: [DEFAULT_PROFILE], active: DEFAULT_PROFILE };

/* ── name hygiene ── */

/**
 * Clean a profile name: strip control chars (same guard the API routes use),
 * collapse whitespace, and cap length. Returns "" for anything empty/garbage.
 */
function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_NAME_LEN);
}

/** Case-insensitive membership test (names are unique ignoring case). */
function includesName(list: string[], name: string): boolean {
  const lower = name.toLowerCase();
  return list.some((n) => n.toLowerCase() === lower);
}

/* ── shape-check ── */

/** Coerce a parsed JSON blob into a valid ProfilesState (drop anything odd). */
function coerceState(raw: unknown): ProfilesState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return EMPTY_STATE;
  const s = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const profiles: string[] = [];
  if (Array.isArray(s.profiles)) {
    for (const item of s.profiles) {
      const name = cleanName(item);
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      profiles.push(name);
      if (profiles.length >= MAX_PROFILES) break;
    }
  }
  if (profiles.length === 0) profiles.push(DEFAULT_PROFILE);
  // Active must be one of the profiles; fall back to the first.
  const activeClean = cleanName(s.active);
  const active = activeClean && includesName(profiles, activeClean)
    ? profiles.find((p) => p.toLowerCase() === activeClean.toLowerCase())!
    : profiles[0];
  return { profiles, active };
}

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

/* ── read / write ── */

function readState(): ProfilesState {
  if (typeof window === "undefined") return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    return raw ? coerceState(JSON.parse(raw)) : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

function writeState(state: ProfilesState): void {
  try {
    window.localStorage.setItem(PROFILES_KEY, JSON.stringify(state));
    // Mirror the active name to its own key for a future namespace prefix.
    window.localStorage.setItem(ACTIVE_KEY, state.active);
  } catch {
    // Storage full or blocked — best-effort, never throws into React.
  }
  emit();
}

/* ── public API ── */

/** All profile names (at least the default). Client-only. */
export function getProfiles(): string[] {
  return readState().profiles;
}

/** The active profile name (defaults to "Me"). Client-only. */
export function getActiveProfile(): string {
  return readState().active;
}

/**
 * Switch the active profile. No-op if the name isn't a known profile. Does NOT
 * rewrite or swap any workspace data (that needs the workspace refactor — see
 * the file header); it only changes which identity is labeled as active.
 */
export function setActiveProfile(name: string): void {
  if (typeof window === "undefined") return;
  const clean = cleanName(name);
  if (!clean) return;
  const state = readState();
  if (!includesName(state.profiles, clean)) return;
  const active = state.profiles.find((p) => p.toLowerCase() === clean.toLowerCase())!;
  writeState({ ...state, active });
}

/**
 * Add a new profile and make it active. Ignored when blank, a duplicate
 * (case-insensitive), or the cap is reached. Returns the resulting profile
 * list so callers don't need a second read.
 */
export function addProfile(name: string): string[] {
  if (typeof window === "undefined") return EMPTY_STATE.profiles;
  const clean = cleanName(name);
  const state = readState();
  if (!clean || includesName(state.profiles, clean) || state.profiles.length >= MAX_PROFILES) {
    return state.profiles;
  }
  const profiles = [...state.profiles, clean];
  writeState({ profiles, active: clean });
  return profiles;
}

/* ── hooks ── */

/** Reactive active-profile name. Hydration-safe (server snapshot = "Me"). */
export function useActiveProfile(): string {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => readState().active, []),
    () => DEFAULT_PROFILE,
  );
}

export interface ProfilesView {
  profiles: string[];
  active: string;
  setActive: (name: string) => void;
  add: (name: string) => void;
}

/**
 * Reactive view of the profile list + active selection. Hydration-safe: the
 * server snapshot is the default single-profile state, so SSR markup and the
 * first client render match; real values appear after hydration.
 */
export function useProfiles(): ProfilesView {
  const raw = useSyncExternalStore(
    subscribe,
    useCallback(() => {
      try {
        return typeof window === "undefined" ? null : window.localStorage.getItem(PROFILES_KEY);
      } catch {
        return null;
      }
    }, []),
    () => null,
  );
  const state = raw ? parseStateJson(raw) : EMPTY_STATE;
  return {
    profiles: state.profiles,
    active: state.active,
    setActive: setActiveProfile,
    add: addProfile,
  };
}

/* Tiny memo cache: same raw JSON string → same object identity (keeps
   getSnapshot referentially stable between store changes, as
   useSyncExternalStore requires). */
let lastRaw: string | null = null;
let lastValue: ProfilesState = EMPTY_STATE;
function parseStateJson(raw: string): ProfilesState {
  if (raw === lastRaw) return lastValue;
  lastRaw = raw;
  try {
    lastValue = coerceState(JSON.parse(raw));
  } catch {
    lastValue = EMPTY_STATE;
  }
  return lastValue;
}
