# Lotline: real estate comps, property tax and CMA tool for agents

Open-source property intelligence web app for real estate agents: comparable sales (CMA), property tax detail, investment math, and remodel cost estimates for any home, built on Next.js with a Python public-records engine.

[![License: MIT](https://img.shields.io/github/license/nyaungnicholas-wq/lotline)](LICENSE)
[![TypeScript](https://img.shields.io/badge/language-TypeScript-3178c6)](https://www.typescriptlang.org/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black)](https://nextjs.org/)
[![CI](https://github.com/nyaungnicholas-wq/lotline/actions/workflows/ci.yml/badge.svg)](https://github.com/nyaungnicholas-wq/lotline/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-lotline--nine.vercel.app-14b8a6)](https://lotline-nine.vercel.app)

![Lotline home page](docs/screenshot.png)

> **Demo property dataset, real public records.** The core property dataset defaults to a
> clearly-labeled, deterministic **synthetic dataset**, but several surfaces serve **real
> government data with no keys at all**: `/intel` (permits, code violations, tax delinquency,
> trustee/sheriff sales, ingested by the local Python engine, see `engine/README.md`),
> `/coverage` + the official CA county assessor adapters, and the FEMA/USGS/Open-Meteo/OSM
> enrichment on every property page. Paid vendors (RentCast, ATTOM, Google, LLMs) are wired
> as swappable adapters: add keys and they go live with **no code changes** (see below).
> Every surface labels its true source: demo data always says "Demo."

## Features

- Comparable sales and a print-friendly CMA report
- Property tax detail, investment math (cap rate, cash flow) and a transparent 0-100 property score
- Damage and remodel cost estimator, optionally auto-filled from listing photos by an AI inspector
- AI Concierge chat that routes questions to appraiser, analyst, inspector and records specialists
- Keyless public data: FEMA flood zones, USGS elevation/seismic, air quality, nearby amenities, CA county assessor records
- Public-records distress feed (permits, code violations, tax delinquency, trustee/sheriff sales) from a Python ingestion engine
- Pluggable data providers (MLS/RESO, ATTOM, RentCast, PropertyRadar, Google Places) behind one interface, with per-field provenance

The full feature map is under [What's inside](#whats-inside).

## Quick start

Prerequisites: Node.js 20+ (tested on 24) and npm. For the optional Python engine: Python 3.11+ and [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/nyaungnicholas-wq/lotline.git
cd lotline
npm ci
cp .env.example .env.local   # optional: every key is optional
npm run dev                  # http://localhost:3000
```

No environment variables are required. With nothing configured, Lotline runs in **demo mode**
and the UI says so on every data surface. `.env.example` lists every supported variable.

Test, lint and build:

```bash
npm test          # Vitest suite
npm run lint      # ESLint
npm run build     # production build
cd engine && uv run pytest   # Python engine tests
```

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Vitest suite |

---

## How it works

Pages never call a vendor directly. All property data flows through `getProvider()`
(`src/lib/providers`), which picks an implementation from the `DATA_PROVIDER` env var and
wraps it in a merge/resolver that combines MLS, agent-direct, public-records and web channels
with per-field provenance. Analysis (comps, taxes, investment, remodel, score) is plain
TypeScript in `src/lib/analysis`. The AI layer in `src/lib/ai` is provider-agnostic and
falls back to a scripted demo concierge when no LLM key is set. The Python engine in `engine/`
ingests government records into SQLite, which backs `/intel`.

## What's inside

| Pillar | Where |
|--------|-------|
| **Comparable prices (CMA)** | `/property/[id]` → Comps; reconciliation in `lib/analysis/comps.ts` |
| **Property tax detail** | `/property/[id]` → Taxes; `lib/analysis/taxes.ts` |
| **Full property details** | `/property/[id]` → Overview; data model in `lib/types.ts` |
| **Investment math** | `/property/[id]` → Investment; `lib/analysis/investment.ts` |
| **Damage & remodel estimate** | `/property/[id]` → Remodel; `lib/analysis/remodel.ts` + `lib/data/cost-tables.ts` |
| **Search / explore** | `/search` (Google Places autocomplete + filters + map) |
| **CMA report** | `/cma/[id]` (print-friendly) |
| **Agent dashboard** | `/dashboard` |
| **AI Concierge** (chat, Pro/Guide modes) | floating dock on every page; brain in `lib/ai/concierge.ts` |
| **Inspector** (photo condition → estimator) | `/property/[id]` → Remodel; `lib/ai/inspector.ts` |
| **Live market** (real active listings) | `/listings`; RentCast adapter in `lib/providers/rentcast-listings.ts` (24h cache, hard cap) |
| **Public data** (FEMA flood + Census) | `/property/[id]` → Overview; `lib/providers/gov-data.ts` (free gov APIs) |
| **Live location & environment** | `/property/[id]` → Overview; `lib/providers/enrichment.ts` — USGS elevation/seismic, Open-Meteo AQI, OSM amenities, FCC block (all free, keyless) |
| **CA county records** (official, keyless) | LA County Assessor + SF DataSF adapters in `lib/providers/county/`; merged with provenance |
| **Intel** (public-records distress feed: permits, code violations, tax delinquency, trustee/sheriff sales) | `/intel`; ingested by the local Python engine (`engine/` — see `engine/README.md`), served via `api/intel/feed` (rate-limited) |
| **Coverage** (live government-record lookups) | `/coverage`; keyless county adapters (Cook IL, LA CA, Maricopa AZ, Miami-Dade FL) via `api/gov-record` + daily `api/cron/gov-refresh` |
| **Compare** (side-by-side of saved homes) | `/compare`; best value per row highlighted |
| **Property Score (0–100)** | transparent composite in `lib/analysis/score.ts`; breakdown card on every property |
| **My workspace** (device-local) | `/dashboard`; saved homes, saved searches, Concierge profile (`lib/workspace.ts`) |
| **Sentinel deal-watch** | `/dashboard`; new-since-last-visit + saved-search matches from the cached feeds |
| **Client share links** | Share button → `/share/[id]` (read-only, owner/parcel data stripped) |
| **Studio** (staging/reno renders) | `/property/[id]` → Studio; env-gated image-gen seam, keyless mode emits a render brief |
| **Persistent chat** | Concierge thread saved on-device (`lotline:concierge-thread`) + clear button |
| **Refresh now** | `/listings` force-refresh (bypasses 24h cache, still cap-guarded) |
| **County scraper (Playwright)** | `lib/providers/county/{scrape-runtime,riverside}.ts`; env-gated `COUNTY_SCRAPER=on` |
| **MLS feed** (RESO via SimplyRETS) | `/mls`; adapter in `lib/providers/simplyrets.ts` |
| **Agent portal** (direct/FSBO submissions) | `/portal` submit · `/portal/review` moderate |
| **Merge/resolver + provenance** | `lib/providers/resolver.ts`; "Where this data comes from" panel |

## The AI layer (LOTLINE_AI_VISION.md, Phase 1)

One front door — the **Concierge** (floating dock, every page). It reads intent, dispatches the
specialist sub-agents **in parallel**, and merges their results into one answer plus cards that
deep-link into the dashboards:

| Specialist | Job | Engine |
|-----------|-----|--------|
| **Appraiser** | comps reconciliation / CMA | `lib/analysis/comps.ts` |
| **Analyst** | cap rate, cash flow, deal grade | `lib/analysis/investment.ts` |
| **Inspector** 👁️ | reads listing photos → condition score, defects, remodel scopes that **auto-fill the estimator** | Claude vision (`lib/ai/inspector.ts`) |
| **Records** | owner, APN, zoning, deed, taxes | public-records channel |

- **Two personas, one brain:** the Pro/Guide toggle switches broker shorthand vs. plain-language
  hand-holding.
- **Env-gated like everything else:** no LLM key → an honest demo concierge (scripted
  intent routing over the same real math engines, labeled as such). The brain is
  provider-agnostic (`lib/ai/claude-guard.ts`): add `ANTHROPIC_API_KEY` (Claude) **or**
  `NVIDIA_API_KEY` / `OPENAI_API_KEY` / `LLM_API_KEY` (any OpenAI-compatible endpoint) in
  `.env.local` and the tool-use brain + photo vision go live.
- **Cost control:** every model call passes the same hard monthly cap guard as RentCast
  (`CLAUDE_MONTHLY_CAP`, counted in the swappable KV store — `.lotline-kv.json` locally,
  Upstash Redis in production).

## The data channels (DATA_STRATEGY.md)

All four acquisition channels, composed by a **merge/resolver** that sits behind `getProvider()`:

1. **MLS** — `lib/providers/simplyrets.ts`, a real RESO-shaped integration. Ships against the free
   SimplyRETS demo dataset (`/mls` page); brokerage credentials swap in via env with no code changes.
   MLS listings open the full workspace (`/property/mls-<id>`), including real photos for the Inspector.
2. **Agent/FSBO direct (the moat)** — `/portal` submissions → `/portal/review` moderation →
   approved listings join the spine as `source: "agent_direct"` (store: `.lotline-submissions.json`).
3. **Public records** — `lib/providers/public-records.ts`: ATTOM when `ATTOM_API_KEY` is set;
   **official CA county adapters (keyless)** — LA County Assessor portal API + SF DataSF roll
   (`lib/providers/county/`) with real per-parcel assessed values, sqft, zoning, tax status
   (no owner names — California county sources don't publish them, and Lotline never invents
   data); deterministic clearly-labeled demo county records for demo homes otherwise. A polite
   gov-only ingest framework (`county/ingest.ts` — robots.txt, rate-limited, `.gov`/`.us` only)
   covers counties that publish records without an API.
4. **Web ingestion** — deliberately NOT scraping commercial sites (see `DATA_STRATEGY.md` §4);
   aggregator APIs + open government data only. Implemented: **FEMA NFHL flood zones** (keyless)
   and **U.S. Census ACS demographics** (free `CENSUS_API_KEY`) on every property page, plus the
   **`/listings` Live market** — real active for-sale listings via RentCast (licensed MLS
   aggregator data, 24h persistent cache, per-day new-metro budget, `prefetch={false}` on cards,
   all behind the hard monthly cap).

The resolver keys records on a normalized address, merges per-field by a priority policy
(agent-direct wins listing-facing fields, public records win ownership, base channel keeps the
rest), and records **per-field provenance** — surfaced on every property page under
"Where this data comes from."

## Tech

- **Next.js 16** (App Router, RSC), **React 19**, **TypeScript**
- **Tailwind v4** design tokens (`src/app/globals.css`)
- **motion** (Framer) + **Lenis** smooth scroll for scroll-driven motion
- **Recharts** for comps / tax / investment / remodel visualizations
- **lucide-react** icons

---

## Going live (swap demo → real data)

Lotline never talks to a vendor directly from a page. All property data flows through one seam:

```ts
import { getProvider } from "@/lib/providers";
const property = await getProvider().get(id);
```

`getProvider()` returns an implementation chosen by the `DATA_PROVIDER` env var. The demo
`MockProvider` is the default; real adapters live in `src/lib/providers/stubs.ts` and implement
the same `PropertyProvider` interface (`list` / `get` / `search` / `suggest`).

### 1. Copy the env file

```bash
cp .env.example .env.local
```

### 2. Pick a provider and add its key

```bash
# .env.local
DATA_PROVIDER=attom          # demo | mls | propertyradar | attom | rentcast
ATTOM_API_KEY=...            # the key for whichever provider you chose
GOOGLE_PLACES_API_KEY=...    # enables real address autocomplete on /search
```

| Provider | Env | Docs |
|----------|-----|------|
| MLS (RESO Web API) | `MLS_RESO_TOKEN`, `MLS_RESO_BASE_URL` | https://www.reso.org/reso-web-api/ |
| PropertyRadar | `PROPERTYRADAR_API_KEY` | https://developers.propertyradar.com/ |
| ATTOM Data | `ATTOM_API_KEY` | https://api.developer.attomdata.com/ |
| RentCast | `RENTCAST_API_KEY` | https://developers.rentcast.io/ |
| Google Places (autocomplete) | `GOOGLE_PLACES_API_KEY` | https://developers.google.com/maps/documentation/places/web-service/op-overview |

### 3. Implement the adapter

Open `src/lib/providers/stubs.ts` and replace the `notConfigured()` bodies of the provider you
chose with `fetch()` calls that map the vendor's response onto Lotline's `Property` /
`PropertySummary` shapes (`src/lib/types.ts`). Because every page already consumes those shapes,
**nothing else changes**. Until a real provider is implemented, selecting it throws a clear error
rather than silently pretending demo data is live — by design.

Google Places autocomplete already has a working implementation in `src/lib/providers/places.ts`
(Places API *New*). It activates automatically when `GOOGLE_PLACES_API_KEY` is set; otherwise the
`/api/places` route returns demo suggestions from the local dataset and labels them as such.

---

## Honesty by design

- The word **"Demo"** appears wherever sample data is shown (`<DemoBadge>` / `<DemoBanner>`).
- Synthetic data is **deterministic** — generated once at module load with a seeded PRNG
  (`src/lib/prng.ts`) so server and client always match (no hydration drift) and reloads are stable.
- Property covers are **generative gradient artwork** (`<PropertyImage>`), never fabricated photos
  of real homes.
- Cost ranges in the remodel estimator are transparent national-average bands (see
  `src/lib/data/cost-tables.ts`) scaled by a regional factor — planning estimates, not contractor bids.

## Project structure

```
src/lib/        cn · format · types · prng
  data/         properties (seeded dataset) · cost-tables · submissions (agent-direct store)
  analysis/     comps · investment · remodel · taxes
  providers/    index (getProvider) · resolver (merge + provenance) · mock · hybrid · rentcast(+guard)
                simplyrets (MLS) · public-records (ATTOM/demo) · stubs · places · types
  ai/           claude-guard (cap-guarded client) · concierge · specialists · inspector
src/components/
  motion/       SmoothScroll · Reveal · CountUp · Parallax · Magnetic · Marquee · ScrollProgress
  ui/           Navbar · Footer · Button · Badge · Stat · Card · DemoBadge · Tabs · Section · Field · PropertyImage · MapView · PropertyCard · Logo
  charts/       CompsScatter · ValueTrend · TaxHistoryChart · InvestmentDonut · RemodelBars
  sections/     landing sections
  property/     property-detail panels & calculators · InspectorPanel · RemodelWorkbench · ProvenancePanel
  concierge/    ConciergeDock (chat, Pro/Guide)
  portal/       SubmitListingForm · ReviewQueue
src/app/        layout · page · search · listings · property/[id] · cma/[id] · compare ·
                coverage · dashboard · intel · mls · portal(+review) · share/[id] ·
                signin · terms · takedown
                api/auth/[...nextauth] · api/concierge(+stream) · api/counsel ·
                api/cron/gov-refresh · api/enrichment · api/gov-record · api/inspector ·
                api/intel/feed · api/listings · api/places · api/portal/{submit,review} ·
                api/sentinel/notify · api/streetview · api/studio · api/workspace
engine/         Python public-records ingestion engine — the SQLite spine behind /intel
```

Engine + launchd operations: see `engine/README.md`.

See `SUPER_PROMPT.md` for the original product/design specification, `LOTLINE_AI_VISION.md` for
the AI agent-team architecture (Phase 1 built), and `DATA_STRATEGY.md` for the four-channel data
acquisition plan (steps 1–4 built).

## Contributing

Issues and pull requests are welcome. Before opening a PR, run `npm test`, `npm run lint`,
`npm run build` and (if you touched `engine/`) `cd engine && uv run pytest`. CI runs the same
checks. Keep the honesty rules above: never present demo data as real.

## License

[MIT](LICENSE)
