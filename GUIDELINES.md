# Lotline — Usage Guidelines & Feature Guide

How to use Lotline, how to switch each data/AI source from demo to live, and
what's built vs. still on the roadmap. Honest by design: every surface tells you
whether it's showing real or demo data.

---

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

With no keys set, Lotline runs on a clearly-labeled demo dataset + free live
government data. Add keys in `.env.local` (copy from `.env.example`) to light up
each real source — no code changes needed.

---

## What's LIVE right now (with the keys in your .env.local)

| Capability | Source | Status |
|---|---|---|
| Active listings + AVM + comps + tax + rent | RentCast | 🟢 live (key set) |
| Listings feed with photos (~10 states, no CA) | Repliers MLS | 🟢 live (sandbox data) |
| County records (assessed values, APN, zoning) | LA County + SF official APIs | 🟢 live, keyless |
| Owner / deed / APN nationwide | ATTOM | 🟢 live (key set) |
| Flood zone, elevation, seismic, air quality, nearby amenities | FEMA / USGS / Open-Meteo / OpenStreetMap / FCC | 🟢 live, keyless |
| Address autocomplete | Google Places | 🟢 live (key set) |
| Public-records distress feed (permits, violations, tax delinquency, trustee/sheriff sales, probate) on `/intel` | local Python engine + official open-data/statutory sources (see `engine/README.md`) | 🟢 live, keyless |

## What needs a key you haven't added yet

| Capability | Add to `.env.local` | Notes |
|---|---|---|
| **AI agent (Concierge + Inspector vision)** | `ANTHROPIC_API_KEY=` **or** `NVIDIA_API_KEY=` | Without it, the concierge runs the honest demo brain. Either key works — the AI layer is provider-agnostic. |
| Census demographics | `CENSUS_API_KEY=` (free) | Income / population / value stats per ZIP. |
| Studio image renders | `STUDIO_IMAGE_API_URL=` + `STUDIO_IMAGE_API_KEY=` | Without it, Studio outputs a copyable render brief instead of an image. |
| PropertyRadar (owners / foreclosure / distress) | `PROPERTYRADAR_API_KEY=` | Adapter slot ready; wire on arrival. |
| County browser-scraper (e.g. Riverside) | `COUNTY_SCRAPER=on` + `RIVERSIDE_SEARCH_URL` + selectors | Fallback for counties with no API; needs live-site tuning. |

### Turning the AI agent live

The personal AI agent runs on **Claude _or_ NVIDIA** (or any OpenAI-compatible
endpoint). Pick one:

```bash
# Option A — Claude (native)
ANTHROPIC_API_KEY=sk-ant-...

# Option B — NVIDIA (free open models, OpenAI-compatible)
NVIDIA_API_KEY=nvapi-...
# optional model overrides:
# LLM_MODEL=nvidia/llama-3.1-nemotron-70b-instruct
# LLM_VISION_MODEL=meta/llama-3.2-90b-vision-instruct
```

Restart the dev server. The Concierge chat and the Inspector's photo-condition
analysis switch from scripted demo to real AI. Cost is hard-capped by
`CLAUDE_MONTHLY_CAP` (default 300 calls/month).

---

## Feature guide

- **Search / Live market** (`/search`, `/listings`) — find properties; "Refresh
  now" forces a fresh RentCast pull (1 API call, cap-guarded).
- **MLS feed** (`/mls`) — Repliers listings with photos; each opens the full workspace.
- **Property page** (`/property/[id]`) — comps, taxes, investment math, remodel
  estimator, Property Score (0–100), live location & environment, county records.
- **Concierge** (floating ✨ button) — chat that runs the specialist team in
  parallel. Pro/Guide toggle. Set your **profile** (gear icon) so it personalizes.
- **Inspector** (Remodel section) — reads listing photos → condition + scopes →
  "Apply to estimator".
- **Counsel** (property page) — drop an inspection/disclosure document → plain-English
  summary + red flags (needs an AI key; scripted demo otherwise).
- **Long-term memory** — tell the Concierge a durable fact ("I only buy duplexes")
  and it remembers across sessions (its `remember_fact` tool); stored on-device
  with the rest of your workspace.
- **Intel** (`/intel`) — the public-records distress feed: permits, code violations,
  tax delinquency, trustee/sheriff sales, probate — ingested continuously by the
  local Python engine (`engine/README.md`) with per-source freshness + staleness banner.
- **Dashboard** (`/dashboard`) — your workspace: saved homes, saved searches,
  profile, **deal criteria**, **My brand**, and the **Sentinel** deal-watch briefing.
- **Compare** (`/compare`) — side-by-side of your saved homes; best value per row highlighted.
- **Deal criteria** — set min cap rate / cash flow / score in your profile; every
  property shows a **Deal fit** badge and the Concierge calls out pass/fail.
- **Brand on reports** — set "My brand"; the **Share** button bakes it into the
  link, and it appears on the printed CMA. Client-facing views never show
  owner/APN/private data.
- **Agent portal** (`/portal`) — submit off-market listings; moderate at `/portal/review`.

---

## Honesty & privacy rules (built into the app)

- Nothing is fabricated: a source that returns no data shows "—", never a guess.
- Every data surface is labeled with its true source (demo vs. live vs. which vendor).
- California county sources publish **no owner names** — Lotline never invents them.
- Client-facing share reports strip owner name, mailing address, APN, and provenance.
- Workspace data (saved homes, profile, brand, chat) is stored **on your device**
  only — no account, no server copy (until accounts land; see roadmap).
- No commercial-site scraping (Zillow/Redfin/Realtor) — illegal and fragile.
  Government/open data only.

---

## Roadmap (not yet built)

- **School / crime ratings** and **rent comps / STR revenue** — pending
  free-source verification.
- **Accounts + cross-device sync** — Google login + database so saved homes,
  searches, brand, and chats follow you across devices. Largest item, and the
  prerequisite for a real production deploy (the file-based caches must move to a
  shared KV/Redis store in serverless).

---

## Verify before shipping

```bash
npx tsc --noEmit    # types
npm run lint        # lint
npm run build       # production build (51 routes)
```

Do **not** deploy until the caching note above is handled — the RentCast/AI spend
caps depend on a shared counter, which local JSON files can't provide across
serverless instances.
