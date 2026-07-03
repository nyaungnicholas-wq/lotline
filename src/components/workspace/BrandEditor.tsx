"use client";

import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { useBrand, setBrand } from "@/lib/workspace";
import { Card, CardHeader } from "@/components/ui/Card";

/**
 * "My brand" — the agent's name/brokerage/phone/tagline that gets stamped on
 * client-facing share reports (the Share button bakes it into the link). Stored
 * on this device only.
 */
const field =
  "h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none";

export function BrandEditor() {
  const brand = useBrand();
  const [draft, setDraft] = useState<{
    name: string;
    brokerage: string;
    phone: string;
    tagline: string;
  } | null>(null);

  const start = () =>
    setDraft({
      name: brand?.name ?? "",
      brokerage: brand?.brokerage ?? "",
      phone: brand?.phone ?? "",
      tagline: brand?.tagline ?? "",
    });

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setBrand({
      name: draft.name.trim() || undefined,
      brokerage: draft.brokerage.trim() || undefined,
      phone: draft.phone.trim() || undefined,
      tagline: draft.tagline.trim() || undefined,
    });
    setDraft(null);
  };

  return (
    <Card className="p-6">
      <CardHeader
        icon={<BadgeCheck className="h-4 w-4" aria-hidden />}
        title="My brand"
        subtitle="Stamped on shared client reports"
        action={
          !draft && (
            <button
              type="button"
              onClick={start}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-white/5 hover:text-paper cursor-pointer"
            >
              Edit
            </button>
          )
        }
      />
      {draft ? (
        <form onSubmit={save} className="mt-4 space-y-3">
          <input aria-label="Your name" className={field} placeholder="Your name" maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          <input aria-label="Brokerage" className={field} placeholder="Brokerage" maxLength={80} value={draft.brokerage} onChange={(e) => setDraft({ ...draft, brokerage: e.target.value })} />
          <input aria-label="Phone" className={field} placeholder="Phone" maxLength={30} value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          <input aria-label="Tagline" className={field} placeholder="Tagline (optional)" maxLength={120} value={draft.tagline} onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} />
          <div className="flex gap-2">
            <button type="submit" className="rounded-full bg-gradient-to-r from-teal-500 to-azure-500 px-4 py-2 text-xs font-semibold text-ink-950 cursor-pointer">
              Save brand
            </button>
            <button type="button" onClick={() => setDraft(null)} className="rounded-full px-3 py-2 text-xs text-muted hover:text-paper cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      ) : brand ? (
        <div className="mt-4">
          <div className="font-display text-lg font-semibold text-paper">{brand.name ?? "—"}</div>
          <div className="text-sm text-muted">{[brand.brokerage, brand.phone].filter(Boolean).join(" · ")}</div>
          {brand.tagline && <p className="mt-1 text-sm italic text-muted">&ldquo;{brand.tagline}&rdquo;</p>}
        </div>
      ) : (
        <p className="mt-4 text-sm leading-relaxed text-muted">
          No brand set. Add your name, brokerage, and tagline — they&apos;ll appear on every report
          you share with a client. Stored only on this device.
        </p>
      )}
    </Card>
  );
}
