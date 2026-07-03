"use client";

import { useEffect } from "react";

/**
 * Registers the PWA service worker (/sw.js) on mount. Fully guarded and
 * best-effort: if service workers are unsupported or registration fails, it
 * no-ops silently and never throws. Renders nothing.
 *
 * The SW itself (public/sw.js) is a network-first passthrough that never
 * caches API routes or serves stale data, so registering it cannot break
 * live data — it only enables installability.
 */
export function RegisterSW() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    let cancelled = false;

    const register = () => {
      if (cancelled) return;
      try {
        navigator.serviceWorker.register("/sw.js").catch(() => {
          // registration failed (blocked, insecure context, etc.) — ignore
        });
      } catch {
        // synchronous throw (very old browsers) — ignore
      }
    };

    // Wait for load so SW registration never competes with first paint.
    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener("load", register);
    };
  }, []);

  return null;
}
