"use client";

import { useState } from "react";
import { ScrollText, Loader2, AlertTriangle, ListChecks, Info } from "lucide-react";
import type { CounselReport } from "@/lib/ai/counsel";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

/**
 * Counsel panel — Document Intelligence. Paste an inspection report, seller
 * disclosure, or HOA document; Counsel returns a plain-English summary, the
 * key facts it could verify from the text, and severity-ranked red flags.
 *
 * Style mirrors InspectorPanel: glass Card, teal accents, severity-tinted
 * findings, an honest source badge, and a demo note when no AI key is set.
 */

const SEVERITY_TONE = {
  high: "risk" as const,
  medium: "warn" as const,
  low: "neutral" as const,
};

const PLACEHOLDER =
  "Paste an inspection report, disclosure, or HOA doc…\n\ne.g. “Roof shows moderate wear with two cracked tiles. Foundation has a hairline crack along the north wall. Electrical panel updated 2019. No evidence of active leaks.”";

export function CounselPanel() {
  const [text, setText] = useState("");
  const [report, setReport] = useState<CounselReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyze = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/counsel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as { report?: CounselReport; error?: string };
      if (data.report) {
        setReport(data.report);
      } else if (data.error === "cap") {
        setError("The AI cost guard has hit its monthly cap — no further document reads this month.");
      } else if (data.error === "rate_limited") {
        setError("Rate limited — give it a few seconds and try again.");
      } else if (data.error === "empty") {
        setError("Paste some document text first.");
      } else {
        setError("Counsel couldn't analyze that document. Try again.");
      }
    } catch {
      setError("Couldn't reach the server — try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <CardHeader
        icon={<ScrollText className="h-4 w-4" aria-hidden />}
        title="Counsel — document intelligence"
        subtitle="Paste an inspection report, disclosure, or HOA doc for a plain-English read and red-flag scan"
      />

      <div className="mt-5">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={PLACEHOLDER}
          rows={8}
          className="w-full resize-y rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-paper placeholder:text-faint focus:border-teal-500/40 focus:outline-none focus:ring-1 focus:ring-teal-500/30"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-faint tnum">
            {text.length.toLocaleString()} / 12,000 characters
          </span>
          <Button size="sm" onClick={analyze} disabled={busy || !text.trim()}>
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Reading…
              </>
            ) : report ? (
              "Re-analyze"
            ) : (
              <>
                <ScrollText className="h-4 w-4" aria-hidden />
                Analyze
              </>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-warn/25 bg-warn/[0.07] px-4 py-3 text-sm text-warn">
          {error}
        </p>
      )}

      {report && (
        <div className="mt-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={report.source === "ai" ? "teal" : "warn"}>
              {report.source === "ai" ? "AI analysis" : "Keyword scan"}
            </Badge>
            {report.redFlags.length > 0 && (
              <Badge tone="risk">
                {report.redFlags.length} red flag{report.redFlags.length === 1 ? "" : "s"}
              </Badge>
            )}
          </div>

          {/* summary */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
              Summary
            </h4>
            <p className="text-sm leading-relaxed text-muted">{report.summary}</p>
          </div>

          {/* red flags */}
          {report.redFlags.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-faint">
                <AlertTriangle className="h-3.5 w-3.5 text-risk" aria-hidden />
                Red flags
              </h4>
              <ul className="space-y-1.5">
                {report.redFlags.map((f, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-muted">
                    <Badge tone={SEVERITY_TONE[f.severity]} className="mt-0.5 shrink-0 capitalize">
                      {f.severity}
                    </Badge>
                    <span>{f.item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* key facts */}
          {report.keyFacts.length > 0 && (
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-faint">
                <ListChecks className="h-3.5 w-3.5 text-teal-300" aria-hidden />
                Key facts
              </h4>
              <ul className="space-y-1.5">
                {report.keyFacts.map((fact, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-teal-300/70" aria-hidden />
                    <span>{fact}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {report.source === "demo" && (
            <p className="flex items-start gap-2 rounded-xl border border-warn/25 bg-warn/[0.06] px-4 py-3 text-xs leading-relaxed text-warn">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              Add an AI key for full document analysis — this is a basic keyword scan.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
