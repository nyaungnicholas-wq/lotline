/**
 * workspace-sync — client helper that mirrors the localStorage workspace to the
 * server (/api/workspace) for signed-in users, and pulls it back on a new device.
 *
 * This is the SYNC layer. localStorage stays the offline source of truth; these
 * two functions move that data to/from the kv store keyed by session user.id.
 *
 * HONESTY: sync is real for a Google account (one stable id across devices). A
 * guest id is random per login (see src/auth.ts), so guest data only syncs within
 * that one guest session — this helper does NOT make guests cross-device.
 *
 * Dependency-free and defensive: every localStorage / fetch access is guarded so
 * private mode, blocked storage, or a 401 degrades to "no sync", never a crash.
 * No "use client" needed for a lib module; we still guard `typeof window`.
 */

/** The localStorage keys that make up a Lotline workspace (order is not meaningful). */
export const WORKSPACE_KEYS = [
  "lotline:saved-properties",
  "lotline:saved-searches",
  "lotline:concierge-prefs",
  "lotline:brand",
  "lotline:concierge-memory",
  "lotline:sentinel",
] as const;

export type WorkspaceKey = (typeof WORKSPACE_KEYS)[number];

/** Response shape from GET /api/workspace. */
interface WorkspaceResponse {
  workspace: Record<string, string> | null;
  signedIn: boolean;
}

/**
 * Pull the server-side workspace. Returns the map of localStorage-key → value
 * string it contains when the user is signed in and a server copy exists;
 * otherwise null (not signed in, no server copy, or any failure).
 */
export async function pullWorkspace(): Promise<Record<string, string> | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await fetch("/api/workspace", { method: "GET", cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as WorkspaceResponse;
    if (!data.signedIn || !data.workspace || typeof data.workspace !== "object") return null;
    // Keep only known keys with string values — ignore anything unexpected.
    const out: Record<string, string> = {};
    for (const key of WORKSPACE_KEYS) {
      const v = (data.workspace as Record<string, unknown>)[key];
      if (typeof v === "string") out[key] = v;
    }
    return out;
  } catch {
    return null;
  }
}

/** Collect the current workspace localStorage values into a plain object. */
function collectLocalWorkspace(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of WORKSPACE_KEYS) {
    try {
      const v = window.localStorage.getItem(key);
      if (v != null) out[key] = v;
    } catch {
      // Blocked/unavailable storage — skip this key.
    }
  }
  return out;
}

/**
 * Push the current localStorage workspace to the server (best-effort). Only does
 * anything when the user is signed in — but we don't gate on a separate check:
 * the PUT returns 401 for guests-without-session, which we swallow. Errors are
 * always swallowed so a sync hiccup can't affect the app.
 */
export async function pushWorkspace(): Promise<void> {
  if (typeof window === "undefined") return;
  const blob = collectLocalWorkspace();
  // Nothing to sync — skip the round-trip.
  if (Object.keys(blob).length === 0) return;
  try {
    await fetch("/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(blob),
      cache: "no-store",
    });
    // Ignore the response entirely: 401 (no session), 413 (too large), 429
    // (rate limited) or success — none of them should surface to the user.
  } catch {
    // Network error — best-effort push, swallow.
  }
}
