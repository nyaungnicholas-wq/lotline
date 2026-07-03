# Lotline — AI Real Estate Operating System (Vision)

> From a property-research app → a conversational AI agent that runs a **team of
> specialist sub-agents in parallel**, **sees and generates images**, and does
> everything a **broker** *or* a **regular person** needs — faster than any human.

---

## North star

One front door — the **Concierge** — that you talk to (chat or voice). It figures out
what you need, fans the work out to **specialist sub-agents that run at the same time**
(so a full property workup that takes an agent an afternoon happens in seconds), then
hands you a clean answer, a document, or a picture.

Two personas, one brain:
- **Pro mode (broker/agent):** CMAs, listings, leads, marketing, negotiation, a farm-area
  intelligence feed, CRM.
- **Guide mode (regular person):** "what's it worth, can I afford it, is it a good deal,
  walk me through buying/selling" — simple, hand-holding, no jargon.

---

## The Concierge (orchestrator)

The one agent you interact with. It: understands intent → plans → **dispatches the right
specialists in parallel** → merges their results → replies. It holds the shared
**workspace** (the property/deal you're on, your client, your preferences, history) so
every specialist has context. Think "team lead who instantly delegates to 14 experts."

---

## The specialist sub-agents (the team)

Each is its own scoped agent — its own instructions, its own tools/data — so it's fast
and expert at one job. They run concurrently.

| Agent | Job | Powered by |
|-------|-----|-----------|
| **Scout** | Find matching properties (MLS + off-market); watch for new/price-drops | MLS feed, records, criteria |
| **Appraiser** | AVM, comps reconciliation, CMA, pricing strategy | RentCast/ATTOM comps |
| **Assessor** | Tax, deeds, ownership, liens, permit history | Public records, Shovels |
| **Analyst** | Cap rate, cash flow, ROI, financing scenarios, deal score | Investment engine |
| **Inspector** 👁️ | **Reads listing photos** → condition, defects, renovation scope + cost + ARV | **Image analysis** |
| **Studio** 🎨 | **Virtual staging, renovation "after" renders, photo cleanup, marketing creatives** | **Image generation** |
| **Scribe** | Listing descriptions, social posts, email/flyer campaigns | LLM + brand voice |
| **Sleuth** | Owner info, skip-trace, foreclosure/distressed (investor leads) | BatchData/PropertyRadar |
| **Cartographer** | Neighborhood, schools, commute, safety, hazard/climate risk | Places, First Street |
| **Counsel** | Parse & summarize disclosures, inspection reports, contracts, title | Document AI |
| **Closer** | Offer strategy + comps-backed negotiation talking points | Comps + market |
| **Matchmaker** | Match buyers ↔ listings, sellers ↔ likely buyers | Preferences + inventory |
| **Ledger** | CRM: clients, saved homes, deals, tasks, follow-ups | App DB |
| **Sentinel** 🔔 | **Autonomous** background watch → proactive alerts/briefings | Scheduled agents |

---

## The two image superpowers (your ask)

**Inspector — image *analysis* (this is a killer feature):**
- Score a home's **condition** from its photos, room by room.
- Detect features (granite, hardwood, pool, updated vs. dated) and **flag issues**
  (roof wear, water stains, foundation cracks) → **feeds the remodel estimator automatically**
  instead of you guessing the condition.
- **Verify the listing**: count beds/baths from photos, sanity-check sqft, flag mismatches.
- Point your phone at a house you drove past → identify it → pull the full profile.

**Studio — image *generation*:**
- **Virtual staging**: empty room → beautifully furnished.
- **Renovation visualizer**: "show this kitchen remodeled" — the *after* picture next to the
  ARV number (Inspector + Analyst + Studio together = "spend $30k → here's the look *and* the value").
- **Photo enhancement**: twilight skies, decluttering, straightening.
- **Marketing on demand**: listing flyers, social carousels, "just listed/sold" graphics.

---

## Ideas I'd add (you asked me to)

- **Voice concierge** — literally talk to Lotline; hands-free while driving to a showing.
- **Snap-to-analyze** — photo of any house → instant full report (multimodal input).
- **Autonomous deal-watch (Sentinel)** — "ping me when a 3bd under $400k in Oak Park drops price" → it monitors and messages you.
- **Renovation-ROI simulator** — pick upgrades → see the render + the ARV + which comps it would then match.
- **Document intelligence** — drop an inspection PDF → plain-English summary, red flags, and it auto-updates the repair estimate.
- **Negotiation coach** — comps-backed talking points + a counteroffer analyzer.
- **Affordability guide** (regular guy) — what can you afford, monthly cost, pre-qual steps.
- **Auto CMA / listing presentation** — a polished, staged, print-ready deck in one click.
- **Market-pulse briefings** — daily/weekly auto-brief for a broker's farm area.
- **First-timer walkthrough** — a guided buying/selling journey that explains each step.
- **Shareable client links** — send a buyer a clean, branded property report they can chat with.

---

## Architecture (how it actually fits)

- **Brain:** built on **Claude** (the Claude API) — the Concierge is the main agent; each
  specialist is a Claude sub-agent with a scoped prompt + its own tools. Fan-out = parallel
  = fast.
- **Tools = the data adapters** from `DATA_STRATEGY.md` (MLS, public records, RentCast, owner
  data) **plus** image-gen and image-analysis tools, **plus** document parsing.
- **Memory/workspace:** shared per-user + per-property context and history (the CRM/Ledger).
- **UI:** today's Lotline app becomes the shell — a chat/voice concierge on one side, the
  rich dashboards/reports the agents produce on the other. Pro vs. Guide is a mode toggle.
- **Cost control:** the same hard-cap pattern we built for RentCast, per data source and per
  model, so it never runs away.

---

## Suggested build phases

1. **Concierge + first 3 specialists** on the data we already have (Appraiser, Analyst,
   Inspector) — chat that answers "everything about this property," with photo-condition
   analysis feeding the remodel estimator.
2. **Studio** (virtual staging + renovation renders) + Scribe (listing/marketing).
3. **Scout + Sentinel** (search + autonomous watch) once the MLS feed is live.
4. **Counsel, Closer, Sleuth, Cartographer, Matchmaker, Ledger** — the full team + CRM.
5. Voice, snap-to-analyze, client share links, Guide mode polish.

---

## Locked decisions

- **Users:** BOTH — one app with a **Pro mode** (broker) and a **Guide mode** (consumer),
  sharing one brain.
- **Interface:** **Hybrid** — a chat/voice **Concierge** is the front door; it opens the
  rich Lotline dashboards/reports the agents produce.
- **Autonomy:** **Proactive + on-demand** — answers when asked, AND background **Sentinel**
  agents watch the market and alert/brief you (with approval gates for real actions).
- **First image power:** **Photo condition analysis (Inspector)** — read photos → condition
  → auto-fill the remodel estimator.

## Phase 1 — the first vertical slice to build

A tight, high-value slice that proves the whole model end-to-end:

1. **Concierge chat** embedded in Lotline (hybrid: chat panel + it opens property dashboards).
2. **Inspector** agent: on a property, pull its photos → **Claude vision** analyzes each →
   returns condition score, detected features, and flagged defects → **auto-populates the
   remodel estimator's condition + scopes** (today you set those by hand).
3. Concierge can already call **Appraiser** (comps/CMA) and **Analyst** (deal math) as tools,
   so "tell me everything about this property" runs them in parallel and replies.
4. Mode toggle (Pro/Guide) changes tone + which tools surface. On-demand only in Phase 1;
   Sentinel (autonomous watch) comes in Phase 3.

**Needs to run:** a **Claude API key** (the agents' brain) in `.env.local`; image analysis
uses Claude's vision. Everything else reuses the app + data adapters we have.

---

## Appendix A — Complete data catalog ("all the information possible")

Everything worth pulling per property, grouped. Each maps to a source (MLS / public
records / RentCast / aggregators / free gov APIs) and an agent.

- **Physical:** beds, baths, sqft, lot size, year built, stories, construction/roof/
  foundation type, HVAC + age, garage, pool, fireplace, basement, ADU.
- **Financial:** AVM value + range, rent estimate, price history, days-on-market, list vs.
  sold, tax bill + history, HOA, insurance estimate, PITI scenarios, price/sqft trend.
- **Ownership & legal:** owner name + occupancy, mailing address, deeds, mortgages, liens,
  title issues, easements, zoning, land use, parcel/APN, legal description.
- **Distress & investment:** pre-foreclosure/foreclosure/auction, tax delinquency, equity,
  absentee owner, likely vacancy, cash-buyer signals, cap rate, cash flow, ARV.
- **Location & lifestyle:** school ratings, walk/bike/transit score, crime/safety, commute
  times, amenities (grocery/parks/dining), demographics, noise, nearby development.
- **Risk & environment:** flood zone, wildfire, wind/hurricane, earthquake, radon,
  environmental hazards/superfund, climate projections, air quality.
- **Utilities & infrastructure:** internet providers + speeds, solar potential, utility
  cost estimates, well/septic vs. municipal, EV/solar readiness.
- **Permits & history:** building permits, renovation history, code violations, prior
  inspections, insurance claims (CLUE).
- **Regulatory:** rent control, short-term-rental (Airbnb) rules, ADU eligibility, historic
  district, special assessments.
- **Market:** neighborhood trend, inventory/absorption, seasonality, appreciation + rent
  forecast, comparable-set analytics.
- **Media:** photos, floor plans, 3D tours, street view, aerial/satellite, drone.

**Single "Property Score" (0–100):** one composite grade combining value, condition, deal
math, risk, and location — the headline number for the "regular guy."

## Appendix B — Extended agents & features (more ideas)

- **Lender** (rates, pre-qual, affordability, scenarios) · **Insurance** (quotes, risk) ·
  **Tax/Depreciation** (investor: depreciation, 1031, cost-seg) · **STR** (Airbnb revenue +
  legality) · **ADU/Development** (can you add a unit? zoning + ROI) · **Contractor**
  (rehab bids, find vendors) · **Transaction** (deadlines, checklists, e-sign) ·
  **Compliance** (Fair Housing, disclosures) · **Comparison** (side-by-side homes) ·
  **Tour** (schedule + route showings) · **Translator** (multi-language Guide mode).
- **Product:** map heatmaps (value/risk/schools), saved searches + alerts, share/collaborate
  with a client or spouse, PDF export (CMA/reports), PWA/mobile, comparison tables,
  timeline view, "explain this to me" tooltips everywhere.

## Appendix C — Secure auth / login spec (Google + cookies)

Login page ("clean UI", built on Lotline's existing design system) with **Sign in with
Google**. Security-by-default:
- **OAuth 2.0 Authorization Code + PKCE**; **client secret server-side only** (never
  `NEXT_PUBLIC`). Recommended lib: **Auth.js (NextAuth v5)** — battle-tested, handles Google
  + secure cookies for us (safer than hand-rolling auth).
- **Session cookie:** `httpOnly`, `Secure`, `SameSite=Lax`, signed/encrypted with `AUTH_SECRET`.
- **CSRF:** OAuth `state` param + Auth.js CSRF token on mutations.
- **Env:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` (in `.env.local`).
- **Demo mode:** "Continue as guest" sets a demo session so login works before real Google
  creds exist (same env-gated pattern as the data adapters).
- **Cookie consent banner:** clear notice for the session + any analytics cookies, with a
  decline option (privacy-first default).
- **Gating:** browse as guest; sign-in unlocks saving, CRM, Pro tools (decide below).
</content>
