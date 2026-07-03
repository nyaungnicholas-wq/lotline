# Lotline — Data Acquisition Plan

How Lotline sources real property data the way the big platforms do — through the
four channels you named — **legally**, and mapped onto Lotline's existing
swappable-adapter architecture.

---

## 0. Guiding truths (read first)

- **The big sites earned their data over years.** Zillow/Redfin have *hundreds* of
  MLS agreements, paid data licenses, and legal teams. A solo/small builder reaches
  that in **stages**, not in one step.
- **Legality is the real constraint**, not code:
  - MLS → needs a signed data agreement (and usually a real-estate license or broker sponsorship).
  - Public records → open government data; use official bulk/API where possible.
  - Direct agent feeds → first-party, no licensing needed (this is your moat).
  - Web scraping → **only** for public/government data, never commercial sites.
- **Lotline is already built for this.** Every source is an adapter behind
  `getProvider()`. Adding a channel = adding an adapter + a `source` tag on the
  `Property`, with **no rewrites** to pages. Each paid source gets the same hard
  **usage-cap guard** we built for RentCast.

---

## 1. MLS (active listings, price drops, status)

**What it is:** the broker-owned listing database — the freshest source of *for-sale*
inventory, price changes, and status.

**How you actually get it (the real process):**
1. You (or a sponsoring broker) get **IDX/VOW approval** from a local MLS. This
   generally requires a **real-estate license or broker sponsorship** and signing the
   MLS's data-license agreement (display rules, attribution, refresh frequency).
2. The MLS points you to its **feed vendor** — commonly **Trestle** (CoreLogic),
   **Bridge** (Zillow Group), **Spark** (FBS), **Paragon**, or **MLS Grid**.
3. That vendor issues a **RESO Web API** endpoint + OAuth2 credentials. RESO Web API
   (OData) is the modern standard we target.

**Shortcut for solo builders:** **SimplyRETS** / MLSImport are *multi-MLS aggregators*
— one normalized API across many MLS backends, and SimplyRETS ships a **demo dataset**
you can build against before you have a real MLS agreement.

**Lotline mapping:** `MlsProvider` adapter (RESO Web API / OData). Build + test against
SimplyRETS demo → swap to a real MLS/aggregator feed once approved. Tag listings
`source: "mls"`.

**Effort/cost:** High (agreements per MLS or aggregator fees; IDX display rules).
Start local (one metro), expand.

---

## 2. Direct broker / agent / FSBO feeds (your moat)

**What it is:** listings entered **directly into Lotline** by agents, brokerages, and
FSBO sellers — off-market, coming-soon, open houses, unique details.

**How you get it:** you **build it**. An "Agent Portal" in Lotline where verified
agents submit listings and enrichments. This is **first-party data you own** — no
license required — and it's the one channel Zillow can't copy for you.

**Lotline mapping:** a `submissions` flow (agent auth + submit form + admin moderation)
that writes into the same `Property` model with `source: "agent_direct"`. Off-market
inventory becomes a genuine differentiator.

**Effort/cost:** Medium (build UI + moderation). Cost: your time. Value: unique.

---

## 3. Public county records (tax, deeds, ownership, lot size, sale history)

**What it is:** official government data — assessments, tax bills, deed transfers
(sales history), ownership, parcel geometry/lot size.

**How you get it (legit, easiest → hardest):**
- **Aggregators (recommended):** one API, nationwide, pre-normalized:
  - **ATTOM** — ~155M properties: deeds/mortgage, tax, AVM, schools, hazard.
  - **Estated** (now part of ATTOM; docs deprecating through 2026 but keys still work).
  - **Regrid** — authoritative **parcel boundaries + lot data**, US & Canada, government-sourced.
  - **RentCast** — already wired (value/comps/tax/rent).
- **County open-data / bulk downloads:** many county assessor & GIS offices publish
  bulk files or parcel APIs (free-ish) — great for a target metro.
- **Direct county scraping:** possible for *public* data, but 3,000+ counties = not
  scalable solo, and each has its own terms/CAPTCHA/rate limits. Prefer bulk/API.

**Lotline mapping:** `PublicRecordsProvider` adapter (start with ATTOM or Regrid), plus
optional per-county ingesters that normalize into the `Property` model, tagged
`source: "public_records"`.

**Effort/cost:** Aggregator = easy + paid. County bulk = cheap + fragmented.

---

## 4. Web scraping — where the honest line is

**Do NOT scrape commercial sites** (Zillow, Redfin, Realtor, PropWire). It violates
their Terms of Service, invites legal exposure (contract/CFAA), the data is *theirs*,
and they actively block it. It's a fragile, risky foundation for a product — we won't
build it. (This is the same reason PropWire couldn't be "hooked up.")

**What IS legitimate:**
- **Public/government data ingestion** — county assessor/GIS portals, `data.gov`,
  Census, HUD, state open-data. This data is *meant* to be consumed.
- Even then: obey `robots.txt`, rate-limit politely, cache aggressively, identify your
  bot, and respect each site's terms. Prefer an official **bulk download or API** over
  scraping the HTML.

**Lotline mapping:** a bounded, scheduled `county-ingest` job module for permitted
open-data sources only — kept clearly separate, rate-limited, and cached. Never points
at a commercial listing site.

**Adjacent enrichment (real APIs, not scraping):** permits/renovation history via
**Shovels.ai**; flood/fire/climate risk via **First Street** — both plug in as their
own adapters when you want the full "damage/condition" picture.

---

## 5. The pragmatic shortcut (what I'd actually recommend)

Aggregator APIs have **already done the MLS agreements and public-records licensing**
and resell it via one key. That *is* "direct feeds + public records," pre-licensed:

| Need | Legit API options |
|------|--------------------|
| Active listings (MLS) | SimplyRETS (start) → Trestle / Bridge / MLS Grid / Spark (real MLS) |
| Ownership / deeds / tax / parcels | ATTOM, Estated, Regrid (parcels), RentCast (wired) |
| Owner / equity / foreclosure / leads | BatchData, RealEstateAPI.com, PropertyRadar |
| Permits / renovation history | Shovels.ai |
| Hazard / climate risk | First Street |

This gets ~90% of the data with **zero** MLS agreements or fragile scraping. Then layer
your **own agent-direct feed** for off-market inventory — the part that's actually a moat.

---

## 6. The real engineering core: a multi-source merge layer

Multiple sources describe the *same* home. The valuable work is a **resolver** that:
- Keys each record on a **normalized address / parcel id (APN)**.
- **Merges** fields by source: listing+price from MLS, owner+tax+deeds from public
  records, value+comps from RentCast/ATTOM, off-market from agent submissions.
- Keeps **per-field source attribution + timestamp** ("provenance") so the UI can show
  *where each number came from* — honest, and a real feature.
- Applies a **freshness/priority policy** (e.g., MLS wins for list price; public
  records win for owner; newest wins on ties).

Lotline already has the `Property` shape and the provider seam; this resolver sits
behind `getProvider()` and composes the adapters.

---

## 7. Phased roadmap

- **Phase 0 — done:** RentCast live (value/comps/tax/rent) + demo showcase + cap guard.
- **Phase 1 — public records:** add ATTOM **or** Regrid adapter → ownership, deeds,
  parcels, tax. (One key, nationwide.)
- **Phase 2 — listings:** add MLS via **SimplyRETS demo** → build/verify → real MLS/IDX
  once licensed or broker-partnered.
- **Phase 3 — your moat:** build the **Agent/FSBO submission portal** (first-party).
- **Phase 4 — enrichment:** county open-data ingesters for gaps; Shovels (permits);
  First Street (hazard); owner/foreclosure (BatchData/RealEstateAPI) if wanted.
- **Cross-cutting:** the merge/resolver layer + a per-source usage cap + source tags.

---

## 8. Legal & compliance checklist (non-negotiable)

- **MLS:** sign IDX/VOW agreements; follow display/attribution/refresh rules; never
  re-scrape another broker's IDX.
- **Public records:** prefer official bulk/API; respect each county's terms.
- **Scraping:** government/open data only; `robots.txt` + rate-limit + cache; **never**
  commercial sites.
- **Fair Housing:** never expose or filter on protected-class data.
- **Privacy (CCPA/state laws):** owner PII handling, opt-out, retention per each
  source's license. Don't compile personal profiles beyond what each license allows.
- **Attribution:** display data-source credit where the license requires it.

---

## 9b. Your situation (locked) + next steps

**Profile:** Brokerage / internal tool · **you have MLS access via a licensed partner** ·
you want **all four channels**. That's the strong case — real MLS is on the table, not
just aggregators.

**Recommended build order (I execute sequentially even though you want all):**
1. **MLS adapter (RESO Web API)** — build + test against the **free SimplyRETS demo**
   (verified working), then point it at your brokerage's real feed. *No dependency to start.*
2. **Agent/FSBO portal** — first-party submissions. *Pure build, no external key.*
3. **Public records adapter** — ATTOM **or** Regrid. *Needs one API key from you.*
4. **Merge/resolver layer** — unify MLS + records + RentCast + submissions by address/APN
   with per-field provenance.
5. **Enrichment** — permits (Shovels), hazard (First Street), owner/foreclosure (BatchData).

**What I need from YOU to switch each real source on:**
- **Real MLS feed:** ask your broker/MLS to start **IDX/VOW approval**. Once approved,
  the MLS points you to its vendor (**Trestle / Bridge / MLS Grid / Spark / Paragon**) and
  issues an **API endpoint + OAuth2 client id/secret** (or a RETS login). Send me: which
  MLS, which vendor, and the credentials → I swap the demo for your live feed.
- **Public records:** an **ATTOM** or **Regrid** API key.
- **Owner / foreclosure (optional):** a BatchData / RealEstateAPI / PropertyRadar key.
- Keys go in `.env.local` (never the terminal), same as RentCast.

**Status:** SimplyRETS demo endpoint verified live (`api.simplyrets.com`, HTTP 200,
RESO-shaped listings). Ready to build the MLS adapter on it now.

---

## 9. What decides the exact build

- Your **goal/scale** (personal tool vs. product vs. brokerage) and **geography**
  (one metro vs. national) — this gates MLS eligibility and effort.
- Whether you (or a partner) hold a **real-estate license / broker sponsorship** —
  required for real MLS access.
- Which data you want **first**: listings (MLS), owner/tax/deeds (public records), or
  off-market (agent feeds).
- **Pragmatic (aggregator APIs)** vs. **DIY (build feeds + county ingesters)**.
</content>
