"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { getBrand } from "@/lib/workspace";
import { encodeBrand } from "@/lib/brand";
import { cn } from "@/lib/cn";

/**
 * Copies a read-only client report link (/share/<id>) to the clipboard.
 * The share view is client-facing: no owner records, no APN, no workspace
 * chrome — just the facts an agent would text to a client.
 */
export function ShareButton({ propertyId }: { propertyId: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Never flip state after unmount.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copyLink() {
    // Carry the agent's brand with the link so the recipient sees a branded
    // report without the agent needing an account/server profile.
    const brand = encodeBrand(getBrand());
    const url =
      `${window.location.origin}/share/${encodeURIComponent(propertyId)}` +
      (brand ? `?b=${brand}` : "");

    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      // Clipboard API blocked (permissions / non-secure context) — fall through.
    }
    if (!ok) {
      // Textarea fallback for contexts without the async clipboard API.
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      document.body.removeChild(ta);
    }
    if (!ok) return;

    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={copyLink}
      title="Copy a read-only client report link"
      aria-live="polite"
      className={cn(
        "inline-flex h-9 cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2",
        copied
          ? "border-teal-500/30 bg-teal-500/12 text-teal-300"
          : "glass text-paper hover:border-[var(--line-strong)] hover:bg-ink-700/40",
      )}
    >
      {copied ? (
        <Check className="h-4 w-4" aria-hidden />
      ) : (
        <Share2 className="h-4 w-4" aria-hidden />
      )}
      {copied ? "Link copied" : "Share report"}
    </button>
  );
}
