"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { pullWorkspace, pushWorkspace, WORKSPACE_KEYS } from "@/lib/workspace-sync";

/**
 * WorkspaceSync — mounts near the app root and keeps the signed-in user's
 * workspace in sync with the server (via /api/workspace).
 *
 * On sign-in: PULL the server workspace and MERGE it into localStorage (server
 * values win for keys the server has), then notify the workspace store so
 * `useWorkspace()` re-renders. workspace.ts subscribes to the "storage" event,
 * so dispatching one after writing is enough to refresh every consumer.
 *
 * While signed in: PUSH the local workspace on change (debounced) and on a slow
 * periodic flush, so edits made on this device reach the server for other devices.
 *
 * HONESTY: this is genuine cross-device sync ONLY for a Google account (stable id
 * across devices). A guest id is per-login (src/auth.ts), so a guest session
 * syncs within itself but not across devices. Renders null.
 */

const DEBOUNCE_MS = 1500; // coalesce bursts of workspace edits into one push
const PERIODIC_FLUSH_MS = 30_000; // safety net for any change we didn't observe

export function WorkspaceSync() {
  const { status } = useSession();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guard so we PULL-merge only once per authenticated session, before we start
  // pushing — otherwise our own merge writes could immediately overwrite the
  // server copy with a half-merged local state.
  const pulledRef = useRef(false);

  useEffect(() => {
    if (status !== "authenticated") {
      pulledRef.current = false;
      return;
    }

    let cancelled = false;

    // 1) Pull once, merge server → localStorage (server wins per key present).
    (async () => {
      if (pulledRef.current) return;
      const server = await pullWorkspace();
      if (cancelled) return;
      pulledRef.current = true;
      if (server) {
        let changed = false;
        for (const key of WORKSPACE_KEYS) {
          const v = server[key];
          if (typeof v !== "string") continue;
          try {
            if (window.localStorage.getItem(key) !== v) {
              window.localStorage.setItem(key, v);
              changed = true;
            }
          } catch {
            // Blocked storage — nothing we can do; skip.
          }
        }
        // Wake up useWorkspace()/Sentinel consumers (they listen for "storage").
        if (changed) {
          try {
            window.dispatchEvent(new Event("storage"));
          } catch {
            // Event constructor unavailable — non-fatal.
          }
        }
      }
      // After the initial merge, push our (now merged) local state up so the
      // server reflects anything this device had that the server didn't.
      if (!cancelled) void pushWorkspace();
    })();

    // 2) Debounced push on any workspace change. workspace.ts emits a "storage"
    //    event for same-tab edits; cross-tab writes fire it natively too.
    const schedulePush = () => {
      if (!pulledRef.current) return; // don't push before the initial merge
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void pushWorkspace();
      }, DEBOUNCE_MS);
    };
    window.addEventListener("storage", schedulePush);

    // 3) Slow periodic flush as a backstop for changes we didn't observe.
    const interval = setInterval(() => {
      if (pulledRef.current) void pushWorkspace();
    }, PERIODIC_FLUSH_MS);

    return () => {
      cancelled = true;
      window.removeEventListener("storage", schedulePush);
      clearInterval(interval);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [status]);

  return null;
}
