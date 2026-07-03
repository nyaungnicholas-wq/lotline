"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UserRound, ChevronDown, Plus, Check } from "lucide-react";
import { useProfiles } from "@/lib/profiles";
import { cn } from "@/lib/cn";

/**
 * ProfileSwitcher — a compact navbar chip showing the active local profile,
 * with a dropdown to switch between profiles or add a new one.
 *
 * HONEST SCOPE: this is a DEVICE-LOCAL identity selector, not accounts and not
 * cross-device sync. Profiles live only in this browser's localStorage. Real
 * accounts/sync need a backend + auth (a separate step). It also does NOT yet
 * isolate data per profile — all profiles currently share the same saved homes,
 * searches, and Concierge prefs (per-profile isolation needs a workspace
 * refactor). So it's labeled "beta" and the dropdown says so plainly.
 */

const field =
  "h-9 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none";

export function ProfileSwitcher() {
  const { profiles, active, setActive, add } = useProfiles();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close the menu and reset the add-row in one place (keeps the reset out of
  // an effect, which the react-hooks lint flags as a cascading render).
  const closeMenu = useCallback(() => {
    setOpen(false);
    setAdding(false);
    setDraft("");
  }, []);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) closeMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, closeMenu]);

  // Focus the name input when the add row appears.
  useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) return;
    add(name); // add() makes the new profile active
    closeMenu();
  };

  const pick = (name: string) => {
    setActive(name);
    closeMenu();
  };

  const toggleMenu = () => {
    if (open) closeMenu();
    else setOpen(true);
  };

  return (
    <div ref={rootRef} className="relative hidden md:block">
      <button
        type="button"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Profile: ${active}. Switch or add a profile`}
        className={cn(
          "flex items-center gap-2 rounded-full border px-3 py-2 text-sm transition-colors",
          "border-white/10 text-muted hover:border-[var(--line-strong)] hover:bg-white/5 hover:text-paper",
          open && "border-[var(--line-strong)] bg-white/5 text-paper",
        )}
      >
        <span className="grid h-5 w-5 place-items-center rounded-full bg-gradient-to-br from-teal-500/30 to-azure-500/30 text-teal-300">
          <UserRound className="h-3.5 w-3.5" />
        </span>
        <span className="max-w-[10ch] truncate font-medium">{active}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 rounded-2xl glass-strong p-2 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)]"
        >
          <div className="px-2 pb-1.5 pt-1">
            <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-faint">
              Profile <span className="text-teal-400">· beta</span>
            </p>
            <p className="mt-1 text-[0.7rem] leading-snug text-faint">
              Device-local identity, not sync. Profiles share the same saved data
              for now.
            </p>
          </div>

          <div className="mt-1 flex flex-col gap-0.5">
            {profiles.map((name) => {
              const isActive = name === active;
              return (
                <button
                  key={name}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  onClick={() => pick(name)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors",
                    isActive ? "bg-white/5 text-paper" : "text-muted hover:bg-white/5 hover:text-paper",
                  )}
                >
                  <span className="truncate">{name}</span>
                  {isActive && <Check className="h-4 w-4 shrink-0 text-teal-400" />}
                </button>
              );
            })}
          </div>

          <div className="mt-1.5 border-t border-white/10 pt-1.5">
            {adding ? (
              <form onSubmit={submitAdd} className="flex items-center gap-1.5 px-1 py-1">
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={32}
                  placeholder="Profile name"
                  aria-label="New profile name"
                  className={cn(field, "flex-1")}
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-r from-teal-500 to-azure-500 text-ink-950 transition-opacity disabled:opacity-40"
                  aria-label="Save profile"
                >
                  <Check className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-muted transition-colors hover:bg-white/5 hover:text-paper"
              >
                <Plus className="h-4 w-4 shrink-0" />
                Add profile
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
