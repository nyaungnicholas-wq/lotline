"use client";

import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";

/**
 * Client boundary that makes the NextAuth session available to `useSession()`
 * anywhere in the tree (UserMenu, and any future account-aware component).
 * Kept as a thin wrapper so the root layout can stay a server component.
 */
export function SessionProviderWrapper({ children }: { children: ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
