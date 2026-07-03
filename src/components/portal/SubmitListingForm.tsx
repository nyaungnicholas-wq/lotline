"use client";

import { useState } from "react";
import { Check, Loader2, Send } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/** Agent/FSBO direct submission form → POST /api/portal/submit (pending until moderated). */

const field =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none";
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-faint";

const TYPES = [
  ["single_family", "Single family"],
  ["condo", "Condo"],
  ["townhouse", "Townhouse"],
  ["multi_family", "Multi-family"],
  ["land", "Land"],
] as const;

const CONDITIONS = [
  ["pristine", "Pristine"],
  ["updated", "Updated"],
  ["average", "Average"],
  ["dated", "Dated"],
  ["distressed", "Distressed"],
] as const;

export function SubmitListingForm() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      const res = await fetch("/api/portal/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, offMarket: form.get("offMarket") === "on" }),
      });
      const data = (await res.json()) as { ok?: boolean; id?: string; fields?: string[] };
      if (data.ok && data.id) {
        setDone(data.id);
      } else if (data.fields) {
        setError(`Check these fields: ${data.fields.join(", ")}`);
      } else {
        setError("Submission failed — try again.");
      }
    } catch {
      setError("Couldn't reach the server — try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Card className="p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-gain/15 text-gain">
          <Check className="h-6 w-6" aria-hidden />
        </span>
        <h2 className="mt-4 font-display text-2xl font-semibold text-paper">Submitted for review</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
          Your listing is pending moderation. Once approved it joins the Lotline property spine as
          a first-party <span className="text-gold">agent-direct</span> record — searchable, with
          the full analysis workspace.
        </p>
        <p className="mt-3 font-mono text-xs text-faint">Reference: {done}</p>
        <Button className="mt-6" variant="secondary" onClick={() => setDone(null)}>
          Submit another
        </Button>
      </Card>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card className="p-6">
        <CardHeader title="Who you are" subtitle="Verified before anything goes live" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="agentName" className={label}>Full name *</label>
            <input id="agentName" name="agentName" required className={field} placeholder="Jordan Rivera" />
          </div>
          <div>
            <label htmlFor="agentEmail" className={label}>Email *</label>
            <input id="agentEmail" name="agentEmail" type="email" required className={field} placeholder="jordan@brokerage.com" />
          </div>
          <div>
            <label htmlFor="agentLicense" className={label}>License # *</label>
            <input id="agentLicense" name="agentLicense" required className={field} placeholder="TX-0123456 (or FSBO)" />
          </div>
          <div>
            <label htmlFor="agentBrokerage" className={label}>Brokerage</label>
            <input id="agentBrokerage" name="agentBrokerage" className={field} placeholder="Optional" />
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <CardHeader title="The listing" subtitle="Only assert what you know — everything else stays blank, honestly" />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="line1" className={label}>Street address *</label>
            <input id="line1" name="line1" required className={field} placeholder="1428 Cypress Bend Dr" />
          </div>
          <div>
            <label htmlFor="city" className={label}>City *</label>
            <input id="city" name="city" required className={field} placeholder="Austin" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="state" className={label}>State *</label>
              <input id="state" name="state" required maxLength={2} className={field} placeholder="TX" />
            </div>
            <div>
              <label htmlFor="zip" className={label}>ZIP</label>
              <input id="zip" name="zip" className={field} placeholder="78745" />
            </div>
          </div>
          <div>
            <label htmlFor="listPrice" className={label}>List / target price ($) *</label>
            <input id="listPrice" name="listPrice" type="number" min={1} required className={field} placeholder="450000" />
          </div>
          <div>
            <label htmlFor="type" className={label}>Type</label>
            <select id="type" name="type" className={cn(field, "appearance-none")}>
              {TYPES.map(([v, l]) => (
                <option key={v} value={v} className="bg-ink-950">{l}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="beds" className={label}>Beds</label>
              <input id="beds" name="beds" type="number" min={0} className={field} placeholder="3" />
            </div>
            <div>
              <label htmlFor="baths" className={label}>Baths</label>
              <input id="baths" name="baths" type="number" min={0} step={0.5} className={field} placeholder="2" />
            </div>
            <div>
              <label htmlFor="sqft" className={label}>Sqft</label>
              <input id="sqft" name="sqft" type="number" min={0} className={field} placeholder="1850" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="yearBuilt" className={label}>Year built</label>
              <input id="yearBuilt" name="yearBuilt" type="number" min={1800} className={field} placeholder="1998" />
            </div>
            <div>
              <label htmlFor="condition" className={label}>Condition</label>
              <select id="condition" name="condition" defaultValue="average" className={cn(field, "appearance-none")}>
                {CONDITIONS.map(([v, l]) => (
                  <option key={v} value={v} className="bg-ink-950">{l}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="description" className={label}>Description</label>
            <textarea
              id="description"
              name="description"
              rows={4}
              className={cn(field, "h-auto py-2.5 leading-relaxed")}
              placeholder="What makes this one worth a look…"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-muted sm:col-span-2">
            <input type="checkbox" name="offMarket" className="h-4 w-4 accent-teal-400" />
            Off-market / coming-soon — not publicly listed anywhere else
          </label>
        </div>
      </Card>

      {error && (
        <p className="rounded-xl border border-warn/25 bg-warn/[0.07] px-4 py-3 text-sm text-warn">{error}</p>
      )}

      <Button type="submit" disabled={busy} size="lg">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        Submit for review
      </Button>
      <p className="text-xs leading-relaxed text-faint">
        Submissions are moderated before anything appears in Lotline. By submitting you confirm you
        have the right to market this property. Fair-Housing rules apply to all listing content.
      </p>
    </form>
  );
}
