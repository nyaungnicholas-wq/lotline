"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { readLastSearch, writeLastSearch } from "@/lib/last-search";

/**
 * Restores a returning visitor's last search, and remembers the current one.
 * Renders nothing.
 *
 * Rules that keep it safe:
 *  - Restore ONLY on a bare visit (no query params) AND only ONCE per session
 *    (a sessionStorage flag), so it never overrides a shared/deep link, an
 *    intentional "Clear filters" (which navigates WITH params), or in-session
 *    navigation back to the page.
 *  - On any visit that HAS params, remember them as the last search.
 * The single-replace + flag guarantees no restore loop.
 */

const RESTORED_FLAG = "lotline:restored";

export function PersistSearch() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();

  useEffect(() => {
    const current = params.toString();

    let alreadyRestored = false;
    try {
      alreadyRestored = sessionStorage.getItem(RESTORED_FLAG) === "1";
    } catch {
      // sessionStorage blocked — treat as "already restored" so we never loop.
      alreadyRestored = true;
    }

    if (!current) {
      // Bare visit — restore the last search once per session, if we have one.
      if (!alreadyRestored) {
        try {
          sessionStorage.setItem(RESTORED_FLAG, "1");
        } catch {
          /* best-effort */
        }
        const saved = readLastSearch();
        if (saved) router.replace(`${pathname}?${saved}`, { scroll: false });
      }
      return;
    }

    // A real search — remember it, and mark restored so a later bare visit this
    // session doesn't override what the user just did.
    writeLastSearch(current);
    try {
      sessionStorage.setItem(RESTORED_FLAG, "1");
    } catch {
      /* best-effort */
    }
  }, [params, pathname, router]);

  return null;
}
