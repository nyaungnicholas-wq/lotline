"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, X, ExternalLink } from "lucide-react";
import type { AgentSubmission } from "@/lib/data/submissions";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { currency, number, propertyTypeLabel, conditionLabel } from "@/lib/format";

const STATUS_TONE = { pending: "warn", approved: "gain", rejected: "risk" } as const;

export function ReviewQueue({ initial }: { initial: AgentSubmission[] }) {
  const [subs, setSubs] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function act(id: string, action: "approve" | "reject") {
    setBusyId(id);
    try {
      const res = await fetch("/api/portal/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = (await res.json()) as { ok?: boolean; status?: AgentSubmission["status"] };
      if (data.ok && data.status) {
        setSubs((prev) => prev.map((s) => (s.id === id ? { ...s, status: data.status! } : s)));
      }
    } finally {
      setBusyId(null);
    }
  }

  if (subs.length === 0) {
    return (
      <Card className="p-10 text-center">
        <p className="text-muted">
          No submissions yet. Agents submit through the{" "}
          <Link href="/portal" className="text-teal-300 underline-offset-2 hover:underline">
            Agent portal
          </Link>
          .
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {subs.map((s) => (
        <Card key={s.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-lg font-semibold text-paper">
                  {s.listing.line1}, {s.listing.city}, {s.listing.state}
                </span>
                <Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge>
                {s.listing.offMarket && <Badge tone="gold">Off-market</Badge>}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                <span className="font-semibold tnum text-paper">{currency(s.listing.listPrice)}</span>
                <span>{propertyTypeLabel(s.listing.type)}</span>
                <span>{s.listing.beds} bd / {s.listing.baths} ba</span>
                {s.listing.sqft > 0 && <span>{number(s.listing.sqft)} sqft</span>}
                <span>{conditionLabel(s.listing.condition)}</span>
              </div>
              {s.listing.description && (
                <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-muted">{s.listing.description}</p>
              )}
              <p className="mt-2 text-xs text-faint">
                {s.agent.name} · {s.agent.email} · Lic {s.agent.license}
                {s.agent.brokerage ? ` · ${s.agent.brokerage}` : ""} ·{" "}
                {new Date(s.submittedAt).toLocaleString()}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {s.status === "approved" && (
                <Button href={`/property/${s.id}`} size="sm" variant="secondary">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  Open
                </Button>
              )}
              {s.status !== "approved" && (
                <Button size="sm" onClick={() => act(s.id, "approve")} disabled={busyId === s.id}>
                  <Check className="h-4 w-4" aria-hidden />
                  Approve
                </Button>
              )}
              {s.status !== "rejected" && (
                <Button size="sm" variant="danger" onClick={() => act(s.id, "reject")} disabled={busyId === s.id}>
                  <X className="h-4 w-4" aria-hidden />
                  Reject
                </Button>
              )}
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
