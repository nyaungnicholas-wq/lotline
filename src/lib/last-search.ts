"use client";

/**
 * Remembers the last search a visitor ran so a RETURNING visitor lands where
 * they left off. Stores only the querystring (filter params — no PII), in
 * localStorage, best-effort. Hydration-safe: every access is guarded.
 */

const KEY = "lotline:last-search";

/** The last search's querystring, e.g. "city=Austin&state=TX&minBeds=3". */
export function readLastSearch(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Persist the current search's querystring; an empty string clears it. */
export function writeLastSearch(qs: string): void {
  if (typeof window === "undefined") return;
  try {
    if (qs) window.localStorage.setItem(KEY, qs);
    else window.localStorage.removeItem(KEY);
  } catch {
    // Storage full/blocked — best-effort, never throws into React.
  }
}
