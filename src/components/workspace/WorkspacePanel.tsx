"use client";

import { useState } from "react";
import Link from "next/link";
import { Bookmark, BedDouble, Bath, Ruler, Plus, Search, UserRound, X, GitCompareArrows } from "lucide-react";
import {
  setPrefs,
  setSavedSearches,
  removeSavedHome,
  useWorkspace,
  type ConciergeFocus,
} from "@/lib/workspace";
import { compactCurrency, number } from "@/lib/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { BrandEditor } from "./BrandEditor";
import { cn } from "@/lib/cn";

/**
 * "My workspace" — the personal, on-device surface: saved homes (the list the
 * property-page Save button writes), saved searches (Sentinel watches these),
 * and the profile the Concierge personalizes to. localStorage only — no
 * account, no server copy.
 */

const field =
  "h-10 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-sm text-paper placeholder:text-faint focus:border-teal-500/50 focus:outline-none";

const FOCUS_OPTIONS: { value: ConciergeFocus; label: string }[] = [
  { value: "homebuyer", label: "Homebuyer" },
  { value: "investor", label: "Investor" },
  { value: "flipper", label: "Flipper" },
];

export function WorkspacePanel() {
  const { prefs, saved, savedSearches } = useWorkspace();
  const [searchDraft, setSearchDraft] = useState({ city: "", state: "", maxPrice: "", minBeds: "" });
  const [profileDraft, setProfileDraft] = useState<{
    city: string;
    state: string;
    budget: string;
    focus: "" | ConciergeFocus;
    minCap: string;
    minCashFlow: string;
    minScore: string;
  } | null>(null);

  const addSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const city = searchDraft.city.trim();
    const state = searchDraft.state.trim().toUpperCase();
    if (!city || state.length !== 2) return;
    const maxPrice = Number(searchDraft.maxPrice);
    const minBeds = Number(searchDraft.minBeds);
    setSavedSearches([
      ...savedSearches,
      {
        city,
        state,
        ...(Number.isFinite(maxPrice) && maxPrice > 0 ? { maxPrice } : {}),
        ...(Number.isFinite(minBeds) && minBeds > 0 ? { minBeds } : {}),
      },
    ]);
    setSearchDraft({ city: "", state: "", maxPrice: "", minBeds: "" });
  };

  const startProfileEdit = () =>
    setProfileDraft({
      city: prefs?.market?.city ?? "",
      state: prefs?.market?.state ?? "",
      budget: prefs?.budgetMax ? String(prefs.budgetMax) : "",
      focus: prefs?.focus ?? "",
      minCap: prefs?.criteria?.minCapRatePct != null ? String(prefs.criteria.minCapRatePct) : "",
      minCashFlow: prefs?.criteria?.minCashFlow != null ? String(prefs.criteria.minCashFlow) : "",
      minScore: prefs?.criteria?.minScore != null ? String(prefs.criteria.minScore) : "",
    });

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileDraft) return;
    const city = profileDraft.city.trim();
    const state = profileDraft.state.trim().toUpperCase();
    const budget = Number(profileDraft.budget);
    const cap = Number(profileDraft.minCap);
    const cf = Number(profileDraft.minCashFlow);
    const sc = Number(profileDraft.minScore);
    const criteria = {
      ...(Number.isFinite(cap) && cap > 0 ? { minCapRatePct: cap } : {}),
      ...(profileDraft.minCashFlow.trim() && Number.isFinite(cf) ? { minCashFlow: Math.round(cf) } : {}),
      ...(Number.isFinite(sc) && sc > 0 ? { minScore: Math.round(sc) } : {}),
    };
    setPrefs({
      ...(city && state.length === 2 ? { market: { city, state } } : {}),
      ...(Number.isFinite(budget) && budget > 0 ? { budgetMax: budget } : {}),
      ...(profileDraft.focus ? { focus: profileDraft.focus } : {}),
      ...(prefs?.notes ? { notes: prefs.notes } : {}),
      ...(Object.keys(criteria).length > 0 ? { criteria } : {}),
    });
    setProfileDraft(null);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
      {/* ── saved homes ── */}
      <Card className="p-6">
        <CardHeader
          icon={<Bookmark className="h-4 w-4" aria-hidden />}
          title="Saved homes"
          subtitle={`${saved.length} saved · stored on this device`}
          action={
            saved.length >= 2 && (
              <Link
                href="/compare"
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-200 transition-colors hover:bg-teal-500/20"
              >
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden />
                Compare
              </Link>
            )
          }
        />
        {saved.length === 0 ? (
          <p className="mt-5 text-sm leading-relaxed text-muted">
            Nothing saved yet — open any property and hit <span className="text-paper">Save</span>{" "}
            next to the price. Saved homes collect here across demo, MLS, and live records.
          </p>
        ) : (
          <ul className="mt-5 space-y-2.5">
            {saved.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3"
              >
                {/* prefetch={false} is load-bearing: saved ids can be street
                    addresses whose pages trigger billed RentCast lookups. */}
                <Link
                  href={`/property/${encodeURIComponent(p.id)}`}
                  prefetch={false}
                  className="min-w-0 flex-1"
                >
                  <div className="truncate text-sm font-medium text-paper">
                    {p.address.line1} · {p.address.city}, {p.address.state}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="font-semibold tnum text-teal-300">
                      {compactCurrency(p.listPrice ?? p.estimatedValue)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <BedDouble className="h-3.5 w-3.5" aria-hidden />
                      {p.beds}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Bath className="h-3.5 w-3.5" aria-hidden />
                      {p.baths}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Ruler className="h-3.5 w-3.5" aria-hidden />
                      {number(p.sqft)} sqft
                    </span>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={() => removeSavedHome(p.id)}
                  aria-label={`Remove ${p.address.line1} from saved homes`}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-white/5 hover:text-paper cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="space-y-6">
        {/* ── profile ── */}
        <Card className="p-6">
          <CardHeader
            icon={<UserRound className="h-4 w-4" aria-hidden />}
            title="My market & profile"
            subtitle="The Concierge and Sentinel personalize to this"
            action={
              !profileDraft && (
                <button
                  type="button"
                  onClick={startProfileEdit}
                  className="rounded-full px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-white/5 hover:text-paper cursor-pointer"
                >
                  Edit
                </button>
              )
            }
          />
          {profileDraft ? (
            <form onSubmit={saveProfile} className="mt-4 space-y-3">
              <div className="grid grid-cols-[1fr_5rem] gap-3">
                <input
                  aria-label="Market city"
                  className={field}
                  placeholder="City (e.g. Los Angeles)"
                  value={profileDraft.city}
                  maxLength={40}
                  onChange={(e) => setProfileDraft({ ...profileDraft, city: e.target.value })}
                />
                <input
                  aria-label="Market state"
                  className={cn(field, "uppercase")}
                  placeholder="CA"
                  maxLength={2}
                  value={profileDraft.state}
                  onChange={(e) => setProfileDraft({ ...profileDraft, state: e.target.value })}
                />
              </div>
              <input
                aria-label="Max budget in dollars"
                className={cn(field, "w-full")}
                type="number"
                min={0}
                placeholder="Max budget ($, optional)"
                value={profileDraft.budget}
                onChange={(e) => setProfileDraft({ ...profileDraft, budget: e.target.value })}
              />
              <div className="flex flex-wrap gap-2">
                {FOCUS_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={profileDraft.focus === o.value}
                    onClick={() =>
                      setProfileDraft({
                        ...profileDraft,
                        focus: profileDraft.focus === o.value ? "" : o.value,
                      })
                    }
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                      profileDraft.focus === o.value
                        ? "border-teal-500/40 bg-teal-500/12 text-teal-200"
                        : "border-white/10 text-muted hover:text-paper",
                    )}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-faint">
                  Deal criteria (your pass/fail thresholds)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    aria-label="Minimum cap rate percent"
                    className={field}
                    type="number"
                    min={0}
                    step={0.5}
                    placeholder="Min cap %"
                    value={profileDraft.minCap}
                    onChange={(e) => setProfileDraft({ ...profileDraft, minCap: e.target.value })}
                  />
                  <input
                    aria-label="Minimum monthly cash flow"
                    className={field}
                    type="number"
                    placeholder="Min CF $/mo"
                    value={profileDraft.minCashFlow}
                    onChange={(e) => setProfileDraft({ ...profileDraft, minCashFlow: e.target.value })}
                  />
                  <input
                    aria-label="Minimum property score"
                    className={field}
                    type="number"
                    min={0}
                    max={100}
                    placeholder="Min score"
                    value={profileDraft.minScore}
                    onChange={(e) => setProfileDraft({ ...profileDraft, minScore: e.target.value })}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="rounded-full bg-gradient-to-r from-teal-500 to-azure-500 px-4 py-2 text-xs font-semibold text-ink-950 cursor-pointer"
                >
                  Save profile
                </button>
                <button
                  type="button"
                  onClick={() => setProfileDraft(null)}
                  className="rounded-full px-3 py-2 text-xs text-muted hover:text-paper cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : prefs && (prefs.market || prefs.budgetMax || prefs.focus) ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {prefs.market && (
                <Badge tone="teal">
                  {prefs.market.city}, {prefs.market.state}
                </Badge>
              )}
              {prefs.budgetMax && <Badge tone="azure">Up to {compactCurrency(prefs.budgetMax)}</Badge>}
              {prefs.focus && (
                <Badge tone="gold">{FOCUS_OPTIONS.find((o) => o.value === prefs.focus)?.label}</Badge>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm leading-relaxed text-muted">
              No profile yet. Set your market, budget, and focus — the Concierge tailors every
              answer to it and Sentinel watches your market. Stored only on this device.
            </p>
          )}
        </Card>

        {/* ── my brand ── */}
        <BrandEditor />

        {/* ── saved searches ── */}
        <Card className="p-6">
          <CardHeader
            icon={<Search className="h-4 w-4" aria-hidden />}
            title="Saved searches"
            subtitle="Sentinel flags new matches"
          />
          {savedSearches.length > 0 && (
            <ul className="mt-4 space-y-2">
              {savedSearches.map((s, i) => (
                <li key={`${s.city}|${s.state}|${i}`} className="flex items-center justify-between gap-2">
                  {/* prefetch={false}: /listings fetches metro data on render. */}
                  <Link
                    href={`/listings?city=${encodeURIComponent(s.city)}&state=${encodeURIComponent(s.state)}`}
                    prefetch={false}
                    className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-paper hover:text-teal-300"
                  >
                    <span className="font-medium">
                      {s.city}, {s.state}
                    </span>
                    {s.maxPrice && <Badge tone="neutral">≤ {compactCurrency(s.maxPrice)}</Badge>}
                    {s.minBeds && <Badge tone="neutral">{s.minBeds}+ bd</Badge>}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSavedSearches(savedSearches.filter((_, j) => j !== i))}
                    aria-label={`Remove saved search ${s.city}, ${s.state}`}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-faint transition-colors hover:bg-white/5 hover:text-paper cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={addSearch} className="mt-4 grid grid-cols-[1fr_4rem] gap-2">
            <input
              aria-label="Search city"
              className={field}
              placeholder="City"
              maxLength={40}
              value={searchDraft.city}
              onChange={(e) => setSearchDraft({ ...searchDraft, city: e.target.value })}
            />
            <input
              aria-label="Search state"
              className={cn(field, "uppercase")}
              placeholder="ST"
              maxLength={2}
              value={searchDraft.state}
              onChange={(e) => setSearchDraft({ ...searchDraft, state: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                aria-label="Max price"
                className={field}
                type="number"
                min={0}
                placeholder="Max $"
                value={searchDraft.maxPrice}
                onChange={(e) => setSearchDraft({ ...searchDraft, maxPrice: e.target.value })}
              />
              <input
                aria-label="Minimum beds"
                className={field}
                type="number"
                min={0}
                placeholder="Min bd"
                value={searchDraft.minBeds}
                onChange={(e) => setSearchDraft({ ...searchDraft, minBeds: e.target.value })}
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-xl border border-teal-500/30 bg-teal-500/10 text-xs font-semibold text-teal-200 transition-colors hover:bg-teal-500/20 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
