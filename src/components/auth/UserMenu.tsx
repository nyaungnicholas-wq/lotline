"use client";

import Link from "next/link";
import { useSession, signOut } from "next-auth/react";
import { UserRound, LogIn, LogOut, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * Compact navbar account control.
 *
 * - loading   → a quiet placeholder chip (no layout shift / flicker).
 * - signed out → a "Sign in" link to /signin.
 * - signed in  → the user's name + a "Sign out" button.
 *
 * Guest sessions get a subtle "local" tag so it stays honest that this is a
 * device-local identity, not a synced account.
 */
export function UserMenu() {
  const { data: session, status } = useSession();

  if (status === "loading") {
    return (
      <span
        className="hidden items-center gap-2 rounded-full border border-white/10 px-3 py-2 text-sm text-faint sm:flex"
        aria-hidden
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      </span>
    );
  }

  if (status !== "authenticated" || !session?.user) {
    return (
      <Link
        href="/signin"
        className={cn(
          "flex items-center gap-2 rounded-full border px-3 py-2 text-sm transition-colors",
          "border-white/10 text-muted hover:border-[var(--line-strong)] hover:bg-white/5 hover:text-paper",
        )}
      >
        <LogIn className="h-3.5 w-3.5" aria-hidden />
        <span className="hidden sm:inline">Sign in</span>
      </Link>
    );
  }

  const name = session.user.name || "Account";
  const isGuest = Boolean(session.user.isGuest);

  return (
    <div className="flex items-center gap-1.5">
      <span
        className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-paper"
        title={isGuest ? "Local session on this device" : name}
      >
        <span className="grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-teal-500/30 to-azure-500/30 text-teal-300">
          <UserRound className="h-3.5 w-3.5" aria-hidden />
        </span>
        <span className="max-w-[10ch] truncate font-medium">{name}</span>
        {isGuest && (
          <span className="hidden rounded-full bg-white/5 px-1.5 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-faint lg:inline">
            local
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={() => signOut({ callbackUrl: "/" })}
        aria-label="Sign out"
        className="grid h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:bg-white/5 hover:text-paper"
      >
        <LogOut className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
