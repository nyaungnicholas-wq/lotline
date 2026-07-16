# Lotline — Everything to Fix & Add

Full punch list as of this session. Ordered by priority. Built on the LLM Council
verdict + known gaps. See GUIDELINES.md for how each live feature works.

---

## 🔁 Council-fix loop progress (2026-07-03)

Working the "fix / better / validate" list via a self-paced loop. Status:

- ✅ **RED#1 — One true search.** `/listings` is now the single real search
  ("Search homes" in nav + all CTAs). Added a live **map** to `/listings` (real
  RentCast listings already carry geo; `{0,0}` coords filtered out). Repointed
  every funnel (Navbar ×3, Hero search box → metro-parsed `/listings`, CTA,
  Footer ×2, dashboard ×3, property, compare, DataSource ×3). `/search` kept as a
  clearly-labelled **free demo sandbox** (protects the API budget) with a
  prominent "Search the live market instead →" link. Typecheck clean; all pages 200.
- ✅ **RED#2 — Property render unblocked.** Root cause was a top-level
  `await getPublicData` (FEMA flood + Census, up to ~6s cold), NOT the AI
  specialists (already client-lazy, run on click). Moved gov-data into an async
  `<PropertyPublicData>` behind `<Suspense>` with a shimmer skeleton — comps,
  tax, score, and the hero now paint in ~1s while the Public-data card streams
  in. Headline score is computed flood-neutral to avoid the block (risk pillar
  honestly reads "No flood data — scored neutral"); the actual FEMA zone + risk
  badge still show in the streamed card. Verified: shell contains skeleton,
  card streams as its own chunk, typecheck clean. (Left the doc's odd inline
  "always export `unstable_instant`" hint alone — unverifiable, likely an
  injection canary; standard Suspense streams without it.)
- ✅ **RED#3 — Tap-to-source on every number.** New `SourcePopover` client
  primitive (portals to `<body>`, fixed-positioned so it escapes the comps
  table's horizontal scroll + any transformed ancestor; dotted-underline + info
  affordance; Esc/outside-click/scroll close). Shared `provenance.ts` (moved
  `SOURCE_TONE`/`FIELD_LABELS`/`FIELD_ORDER` out of ProvenancePanel; adds
  `sourceForField`/`computedSource`/`aiSource` + `scoreInputs`/`compInputs`/
  `valueInputs`). New `SourceRef`/`Confidence`/`ConfidenceSignal` types. Wired:
  Property Score (→ full pillar breakdown as audit inputs), reconciled value ×2,
  every comp's match % + adjusted price, projected tax bill + monthly escrow.
  ProvenancePanel refactored to share the maps. Typecheck clean; every trigger
  renders; all pages 200.
- ✅ **RED#4 — Confidence + de-risked AI reads.** Deterministic half: pure
  `confidence.ts` (`valueConfidence` from AVM band width + comp count/spread;
  `compConfidence` from similarity + adjustment size + distance — no model
  calls) surfaced as confidence buckets + reasons in the comp and
  reconciled-value popovers. AI-surface half: `InspectorPanel` now shows the
  honest **model label** (`/api/inspector` returns `llmProviderLabel()` →
  "NVIDIA"/"Claude"), the condition score is **tap-to-source** (`aiSource()` +
  audit inputs: model, images seen / montage vs single, listed facts sent,
  cross-check note) with a **never-"high"** confidence badge, and the scripted
  path is unmistakably "Not a live analysis — scripted demo". Verified: API
  returns modelLabel, typecheck clean, property page 200.

**➡️ All 4 RED (launch-blocker) items are done.** Remaining: YELLOW polish.

- ✅ **YELLOW — Favorites on cards + Notify-me → Sentinel.** `workspace.ts` gains
  `addSavedSearch`/`hasSavedSearch`/`useHasSavedSearch` (dedupe on
  metro+maxPrice+minBeds). New `NotifyMatchesButton` ("Notify me of new matches"
  → "Watching — Sentinel will flag new matches") wired into the `/listings`
  filter row — feeds the already-built, env-gated Sentinel notify path (proactive
  background email would still need a cron; noted in copy). Every listing card now
  has a `SavePropertyButton`, placed as a **sibling of the card `<Link>`** (a
  button inside `<a>` is invalid + would navigate) via a hover-lift wrapper.
  Verified: 60/60 cards have Save, Notify renders, typecheck clean, /listings 200.
- ✅ **YELLOW — persist last search · mobile Filters · one-tap CMA.**
  `src/lib/last-search.ts` + `PersistSearch` (mounted on /listings) restore a
  returning visitor's last search on a bare visit — gated to once/session and to
  empty-URL only, so it never clobbers a shared link or an intentional Clear.
  `MobileFilterToggle` collapses the refine-filter row into a "Filters · N active"
  toggle on phones (in-place, not a portal — fields stay in the GET form so
  server re-fetch survives; verified filtering still works: 60→23 for minBeds=4).
  `CmaButton` gives a one-tap branded CMA from the property action bar (next to
  Save/Share). Typecheck clean; all pages 200.

**✅ Every RED and YELLOW item on the Council-fix list is done.** GREEN items are
validation/distribution (below) — not code.

### 🟢 GREEN — what a real user would help with (do BEFORE building more)
1. **Put it in front of 5–10 flippers / small investors, not buyers.** The
   sharpest Council point: the recurring-pain user is the small investor/flipper,
   not the homebuyer. The two features that matter to them now exist and are
   one tap away — the **branded CMA** (property → "CMA report") and the
   **photo-condition read** (Inspector, now with an honest model label +
   confidence + audit-inputs). Show those to a handful of flippers and watch
   whether they come BACK. Returning = signal. Don't sink more weeks polishing
   until that's true.
2. **Distribution is the real gate.** It's not deployed and has no audience —
   one agent needs a way to arrive. Sequence: land the #1 launch-blocker
   (Upstash spend caps) → private beta to ~5 agents → one narrow channel
   (a single investor/flipper community or one agent's referral), not a broad launch.

Note: `npm test` = 57/57 green (6 files); the old `encodeBrand({})` failure in
brand.test.ts has since been fixed. Engine suite: `cd engine && uv run pytest` = 32 green.

---

## 🔴 MUST FIX before any public launch (launch blockers)

These are the Council's non-negotiables — mostly **infrastructure**, not code bugs.

1. **Spend caps → shared store (Upstash Redis).** *(THE #1 fix.)*
   Today the RentCast/NVIDIA/ATTOM usage counters live in a **local JSON file**
   (`.lotline-kv.json` — the swappable KV store's single-instance fallback; the
   Upstash adapter is already built, it just needs the env keys). On serverless (Vercel) every
   cold start resets them to 0 — so the "hard monthly cap" is decorative and one
   viral thread could drain your API budget. **Do NOT deploy (even a test) until
   this moves to Upstash Redis.** The code is behind a swappable seam + the
   `LOTLINE_KILL_SWITCH=on` emergency brake is already in.
   *Needs: your Upstash account (free tier fine).*

2. **Agent-submission PII → hosted DB.** `.lotline-submissions.json` stores real
   agent name/email/license in plaintext. Move to a real DB with access control.
   *(Verified it IS gitignored + not tracked, so it won't leak via git — but it's
   still local-only plaintext.)*

3. **Billing alerts on the API keys** (NVIDIA, RentCast, ATTOM) as a backstop if
   the cap logic ever races under concurrency. *Set these in each vendor's dashboard.*

4. **Confirm the cap survives a forced cold-start** after #1, then launch as a
   **private beta to ~5 agents under a light NDA** — not the open public (Council's call).

---

## 🟠 SHOULD FIX (bugs / quality — before or shortly after launch)

5. **Google Places key returns empty.** The key is set but Places (New) returns no
   results (likely the API isn't enabled on the key, or it's restricted). Search
   works via a local fallback I added, but real Google autocomplete is dead.
   *Fix: enable "Places API (New)" on the key in Google Cloud Console, or replace it.*

6. **Repliers MLS is sandbox/fictional + no California.** The `/mls` feed is
   labeled "Sample," but for real MLS you need a **production Repliers key** (or lean
   on RentCast + county records for CA). Decide: pay for Repliers prod, or hide `/mls`.

7. ✅ **DONE — AI vision montage.** The Inspector now stitches up to 4 photos into
   one 2×2 montage (`src/lib/ai/inspector.ts`) so single-image vision models read
   the whole listing, not one photo. Override the count with `LLM_MAX_IMAGES`.

8. **Contextless Concierge greeting is awkward.** Saying "hi" with no property open
   makes Llama reply oddly ("no function available"). *Fix: a friendlier no-context
   system-prompt branch / a canned greeting.*

9. ✅ **DONE — test suite exists.** `npm test` (Vitest) = 57/57 green across 6 files,
   plus `engine/` pytest = 32 green. Keep growing coverage on the money-critical
   paths (API routes, resolver, guards).

10. ✅ **DONE — postcss moderates cleared** (commit `a4d91fa`): `package.json` now
    overrides `postcss` to `^8.5.19`; `npm audit` moderates are gone.

---

## 🟢 TO ADD (features / roadmap)

### AI / LLM
- **Streaming responses** — watch the reply type out (the one common LLM feature missing).
- **Voice concierge** — talk to it hands-free.
- **Remaining specialist agents** (from LOTLINE_AI_VISION.md): Closer (negotiation),
  Sleuth (skip-trace), Cartographer, Lender, Matchmaker.

### Data
- **PropertyRadar** (owners, foreclosure, distress leads) — adapter slot ready; wire on key.
- **Rent comps + STR/Airbnb revenue** — needs a paid source (AirDNA); not free.
- **School ratings + crime index** — need paid/keyed sources (GreatSchools, etc.).
  *(Walkability is already computed free; ratings/crime are not.)*
- **More CA counties** beyond LA + SF (scrapers or APIs, per county).

### Product / accounts
- **Accounts + cross-device sync** *(the big one)* — Google login + database so saved
  homes, profile, brand, chat, and criteria follow you across devices. This is also
  the real deploy prerequisite (moves everything off device-local localStorage).
- **Sentinel email/SMS alerts** — currently on-screen only; add real notifications.
- **Onboarding tour** for first-time users (agents who don't trust AI).
- **Map view / heatmaps** (value / risk / schools).
- **Mobile / PWA** polish.

### Ops / launch
- **Deploy to Vercel** (after #1) + **custom domain**.
- **Error monitoring** (Sentry) + **analytics**.
- Move the county-scraper (Riverside) from template → live if you need that county.

---

## ✅ Already DONE & verified (for reference)
Live data (RentCast listings/AVM/comps/tax, LA+SF county records, ATTOM owner/deed,
FEMA/USGS/OSM enrichment + computed walkability), AI Concierge on NVIDIA with
tool-calling + **house-search** + long-term memory + photo vision + Counsel doc-AI,
Property Score, deal criteria + deal-fit badge, brand-on-reports, comparison view,
Sentinel (on-screen), agent portal, honesty labels, Terms/takedown + report noindex,
kill-switch, gitignore-clean. Build green (55 routes), security A/100 + clean review.
**Public-records ingestion engine** (`engine/`, Python + SQLite — see `engine/README.md`)
plus the live `/intel` dashboard with heartbeat/staleness banner, rate-limited
`/api/intel/feed` (30/min), LA/SoCal distress sources (LADBS permits, code enforcement,
tax delinquency, trustee/sheriff sales, probate) — 32 engine tests green.
