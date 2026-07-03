"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Menu, X, Search } from "lucide-react";
import { Logo } from "./Logo";
import { Button } from "./Button";
import { DemoBadge } from "./DemoBadge";
import { ProfileSwitcher } from "@/components/workspace/ProfileSwitcher";
import { UserMenu } from "@/components/auth/UserMenu";
import { cn } from "@/lib/cn";

// One true search = /listings (real for-sale homes). /search is the free demo
// dataset, kept but clearly labelled "Demo" so nobody confuses it for the real
// market. The old duplicate "Search" + "Live market" pair is what made users
// unsure which page showed real houses.
const LINKS = [
  { href: "/listings", label: "Search homes" },
  { href: "/mls", label: "MLS feed" },
  { href: "/portal", label: "Agent portal" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/search", label: "Demo" },
];

export function Navbar({ demo }: { demo: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // Move focus into the menu when it opens; return it to the toggle on close.
  useEffect(() => {
    if (open) {
      panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
      wasOpen.current = true;
    } else if (wasOpen.current) {
      toggleRef.current?.focus();
      wasOpen.current = false;
    }
  }, [open]);

  return (
    <header className="no-print fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-4">
      <nav
        className={cn(
          "mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-2xl px-4 py-2.5 transition-all duration-300 sm:px-5",
          scrolled ? "glass-strong shadow-[0_10px_40px_-20px_rgba(0,0,0,0.8)]" : "bg-transparent",
        )}
      >
        <div className="flex items-center gap-3">
          <Logo />
          {demo && <DemoBadge className="hidden sm:inline-flex" />}
        </div>

        <div className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-full px-3.5 py-2 text-sm text-muted transition-colors hover:bg-white/5 hover:text-paper"
            >
              {l.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <ProfileSwitcher />
          <UserMenu />
          <Button href="/listings" size="sm" variant="primary" className="hidden sm:inline-flex">
            <Search className="h-4 w-4" />
            Analyze a property
          </Button>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className="grid h-11 w-11 place-items-center rounded-xl text-paper hover:bg-white/5 md:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {open && (
        <div
          ref={panelRef}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          className="mx-auto mt-2 max-w-7xl rounded-2xl glass-strong p-3 md:hidden"
        >
          <div className="flex flex-col">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-4 py-3 text-base text-paper hover:bg-white/5"
              >
                {l.label}
              </Link>
            ))}
            <Button href="/listings" size="md" className="mt-2" onClick={() => setOpen(false)}>
              <Search className="h-4 w-4" />
              Analyze a property
            </Button>
            {demo && <DemoBadge className="mt-3 self-start" />}
          </div>
        </div>
      )}
    </header>
  );
}
