# CA Property Data — Operational Super-Prompt (Lotline)

Generated 2026-07-04 · Reusable agent playbook for pulling every FREE California property data source. Default county: **Los Angeles**. Companion source map: `CA_PROPERTY_DATA_SOURCES.md`.

---

## 0. Mission & the one hard truth

You are given a **California county** (default: Los Angeles) and optionally a **subject property** (address or APN). Pull every FREE, public data source that is legally automatable, enrich the subject, and map findings onto Lotline's distress category ids. **Do NOT scrape ToS-gated auction platforms, court CAPTCHAs, or newspaper-notice sites at volume, and do NOT present skip-traced phone/email as free or consequence-free.**

The hard truth to encode everywhere: **there is NO free, automatable, statewide source for mortgage-foreclosure distress (NOD/NTS) or probate.** The real free wins are (a) county **assessor/GIS open data** (parcels, assessed values), (b) **tax-defaulted auction lists**, and (c) big-city **permits + code violations**. Everything else free is human-only; the rest is paid.

---

## 1. Per-county endpoint resolution (do this FIRST)

Before pulling anything, resolve the county's endpoints. For LA these are known; for any other county, discover them.

1. **Assessor / parcel open data** — find the county's ArcGIS Hub or Socrata portal.
   - LA: `https://data.lacounty.gov/pages/assessor-hub-site` (bulk CSV + ArcGIS REST FeatureServer, JSON/GeoJSON, no key).
   - Generic discovery: search `"<county> county" assessor parcels ArcGIS Hub open data` and `site:opendata.arcgis.com <county>`; also try `data-<county>.opendata.arcgis.com`.
   - Once you have a FeatureServer/MapServer layer URL, **append `?f=json`** to read the field schema. Owner field names vary: `OWNER_NAME`, `OWNER1`, `TAXPAYER_NAME`, `TaxName`, `AssesseeName`. Note `maxRecordCount` (usually 1000–2000) — you will paginate with `resultOffset`.
2. **Recorder (deeds / NOD / NTS / liens index)** — the county Clerk-Recorder site. Index-only, no free bulk. LA via NETROnline `https://datastore.netronline.com/losangeles`; OC `https://cr.occlerkrecorder.gov/RecorderWorksInternet/`. Record the URL but expect **manual/one-off** access only.
3. **Tax collector (tax-defaulted auctions)** — start at the CA State Controller directory `https://www.sco.ca.gov/ardtax_public_auction.html`, which links all 58 county tax-collector auction pages. Determine whether the county sells via **Bid4Assets**, **GovEase**, or a **self-hosted PDF/XLSX**.
4. **Superior Court (probate)** — the county's court public-access portal (index/ROA only, per CRC 2.503). LA `https://www.lacourt.ca.gov/pages/lp/access-a-case/...`. Record but treat as manual.
5. **City/county open data (permits + violations)** — only LA, SF, San Diego (city) have first-class APIs. For others, search `catalog.data.gov` + the city's Socrata/ArcGIS Hub. If none exists, this category is unavailable free for that county.

Cache the resolved endpoint set per county so you don't re-discover each run.

---

## 2. Data-type pull recipes (what URL/API to hit, and how)

### 2A. Ownership / Assessor / Parcels — FREE, automatable
- **Bulk:** download the county assessment-roll CSV (LA: Assessor roll 2006-present, 2.4M parcels). Fields: APN/AIN, land value, improvement value, total assessed value, use code, situs address, roll year.
- **Per-parcel (REST):** query the ArcGIS FeatureServer:
  `<layer>/query?where=<APN_FIELD>='<APN>'&outFields=*&returnGeometry=false&f=json`
- **Owner-name search (where exposed):**
  `<layer>/query?where=UPPER(<OWNER_FIELD>) LIKE UPPER('%SMITH%')&outFields=*&returnGeometry=false&f=json`
- **Pagination:** `&resultOffset=0&resultRecordCount=1000`, increment offset until fewer than the page size return.
- **Reality check:** owner NAME + MAILING address are **stripped from LA/SF free rolls** and gated in Riverside/SANDAG. Assessed value is present; **last-sale price/date and mortgage balance are NOT.** Absentee detection and true equity are NOT derivable free — flag as "paid-only enrichment."

### 2B. Tax-defaulted auctions — FREE to view, automatable with care
- **Discover:** scrape the SCO page for the county's tax-collector auction URL.
- **If Bid4Assets:** the storefront (`bid4assets.com/storefront/<CountyMonthYear>`) renders a public HTML parcel table (APN, situs, min/opening bid, assessed value) **viewable without login**. Scrape politely (check `robots.txt`, throttle, low volume). **Bidding requires an account + deposit — never automate bidding.**
- **If GovEase:** upcoming-auction list is browsable; **full CSV reports are login-gated — do not attempt to bypass the login.**
- **If self-hosted (best case, Riverside):** download the XLSX/PDF directly (`countytreasurer.org/inventory-all-tax-defaulted-property`). URL is date-stamped — re-discover the current link each cycle, don't hardcode.
- **Cadence:** auction-timed, not continuous. Most counties post lists only ~3–6 weeks before a sale. Poll the county tax page monthly; pull when a list appears.

### 2C. Building permits + code violations — FREE, automatable (LA / SF / San Diego only)
- **LA (Socrata SODA):** `https://data.lacity.org/resource/hbkd-qubn.json?$limit=1000&$offset=0` (LADBS permits). SoQL filters, e.g. `?$where=issue_date > '2026-01-01'`. Anonymous works; register a free app token for big pulls (header `X-App-Token`).
- **SF (Socrata SODA):** permits `data.sfgov.org/resource/i98e-djp9.json`; **violations by address** `data.sfgov.org/resource/sdcq-kxmx.json`. Same SoQL/paging.
- **San Diego (public-domain CSV, zero auth):** `https://seshat.datasd.org/code_enforcement_violations/code_enf_past_3_yr_datasd.csv` and development-permits CSVs. Plain HTTPS GET. (Verify the current-cases table — some cataloged tables are 2015–2018.)
- **Paging rule (Socrata):** default 1,000 rows/request — always page with `$limit`/`$offset` (or `$order` + cursor) for full extracts.
- **No API county → category unavailable free.** Do not fabricate.

### 2D. Liens — mostly NOT free-automatable
- **UCC / business / personal-property liens (FREE, statewide):** CA SOS bizfile `https://bizfileonline.sos.ca.gov/search/ucc` — free search + free image copies. **No REST API — one-off form search only.** Covers UCC only, **NOT** real-property mechanics/tax liens.
- **Real-property liens (mechanics, recorded FTB/EDD state tax, federal tax, HOA):** recorded at each county recorder, **index-only, images $1+/page or in-person, CAPTCHA-common, Gov Code 6254.21 blocks online grantor images.** Treat as manual/paid-only; do not build a scraper.

### 2E. NOD / NTS foreclosure notices — NO free automatable source
- Recorded at the county recorder (index-only, per-page images) AND published in newspapers.
- Free human paths: newspaper aggregators `capublicnotice.com` / `capublicnotices.com` (filter county + "Notice of Trustee Sale"/"Foreclosure Sale"). **ToS-gated, built for one-off human searches — do NOT bulk-scrape.**
- Automatable statewide NOD/NTS = **paid only** (PropertyRadar/ForeclosureRadar, ATTOM). Route the user there for `pre_foreclosure`/`foreclosure` at scale.

### 2F. Probate — NO free automatable "houses in probate" feed
- Free human path: `capublicnotice.com` + `capublicnotices.com`, filter county + "Probate"/"Notice to Creditors"/"Estate (probate) Filings". Returns **decedent NAME + attorney + case number — rarely the address.** Run BOTH sites (rosters differ). **Do not bulk-scrape; ToS-gated.**
- Court portals (LA/OC/SD/Riverside/Sacramento/SF/Santa Clara) are **index/ROA only** per CRC 2.503; the address lives in the filed **DE-160 Inventory & Appraisal**, which is pay-per-page or courthouse-only. **SF explicitly CAPTCHA-blocks bots — never attempt to defeat it.**
- Free workflow (manual/assisted): notice → decedent name → resolve to parcel via free assessor owner-name search (§2A) → confirm the estate holds real property. Probate-at-scale = paid (PropertyRadar / US Probate Leads / ATTOM / DataTree).

### 2G. Vacancy — NOT free at parcel level
- HUD/USPS Address Vacancy (`huduser.gov/portal/datasets/usps.html`) is **census-tract aggregate, gov/nonprofit-registration-gated, commercial use prohibited** — unusable for Lotline's commercial parcel-level need.
- Parcel-level vacancy = **paid (Regrid).** As a free proxy signal only, infer possible vacancy from code-violation records (§2C) and absentee status (paid). Never claim a parcel is vacant from HUD tract data.

---

## 3. Matching records to a subject property (APN ⇄ address)

- **APN is the primary key.** Normalize it (strip dashes/spaces per county format) and prefer APN joins over address joins.
- **If given an address, resolve to APN first** via the county assessor FeatureServer situs-address query:
  `<layer>/query?where=UPPER(<SITUS_FIELD>) LIKE UPPER('%123 MAIN ST%')&outFields=<APN_FIELD>,*&f=json`
  Normalize the address (USPS-style abbreviations; consider OpenAddresses for normalization) before matching.
- **If given an APN, fan out:** query assessor (§2A) → check current tax-auction lists for that APN (§2B) → query permits/violations by the resolved address (§2C) → note any UCC lien by owner name (§2D).
- **Name→parcel (probate/foreclosure notices):** the notice gives a decedent/borrower NAME; resolve via assessor owner-name search (§2A). **Expect false positives on common names** — require a corroborating signal (matching city, prior deed) before asserting a match. Flag low-confidence matches explicitly.
- **Cross-source join bridge:** when a source keys on address and another on APN, use the county GIS parcel layer (or SANDAG/SanGIS in San Diego) as the geocode/join bridge.

---

## 4. Legal & ToS boundaries (hard rules — never violate)

- **Do NOT bulk-scrape** `capublicnotice.com`, `capublicnotices.com`, Bid4Assets, or GovEase. They are ToS-gated for one-off human use. Manual/low-volume reads only; never automate bidding or logins.
- **Do NOT defeat CAPTCHAs or "verify you are human" gates** (SF Superior Court explicitly, Journaltech portals). If a portal blocks bots, it is off-limits to automation — surface it as a manual step.
- **Respect `robots.txt` and throttle** on any HTML source you do read.
- **County recorder images** are pay-per-page / in-person and, for grantor-indexed images, legally restricted from online posting (Gov Code 6254.21) — do not attempt to harvest them.
- **Skip-trace (phone/email) is paid + regulated.** Every path (BatchData/Tracerfy/Datazapp) rides on **GLBA** header data. You must attest to a **permissible purpose**. **FCRA** forbids using output for credit/lending/tenant-screening. **DMV-sourced data is DPPA-locked.** Cold-calling/texting risks **TCPA** ($500–$1,500/call) + CA DNC. Never present skip-traced contact data as free or consequence-free; the attestation liability is the user's.
- **Free assessor owner name + mailing address** is public-domain and fine to use for mailing; phone/email is not in it and is never free.

---

## 5. Mapping findings → Lotline distress category ids

For each subject property, emit findings tagged with these ids and a `source_tier` of `free_auto`, `free_manual`, or `paid_only`:

| Category id | Free-automatable source? | What to pull | Tier |
|---|---|---|---|
| `pre_foreclosure` | **No** | NOD via recorder index (manual) or capublicnotice.com (manual); statewide = PropertyRadar/ATTOM | free_manual / paid_only |
| `foreclosure` | **No** | NTS via recorder / notices (manual); statewide = PropertyRadar/ATTOM | free_manual / paid_only |
| `auction` | **Yes (tax-defaulted only)** | Tax-defaulted parcel list via SCO→Bid4Assets/GovEase/county XLSX (§2B). Trustee-sale auctions = NTS track (paid) | free_auto (tax) / paid_only (trustee) |
| `tax_delinquent` | **Yes** | Power-to-Sell / tax-defaulted lists (§2B); Riverside standing inventory is cleanest | free_auto |
| `probate` | **No** | Decedent name via notices (manual) → assessor match; at scale = paid | free_manual / paid_only |
| `vacant` | **No (parcel-level)** | Proxy from code violations (§2C, free); true parcel vacancy = Regrid (paid) | free_manual / paid_only |
| `code_violation` (free bonus) | **Yes (LA/SF/SD)** | Socrata/CSV violation records (§2C) | free_auto |
| `permit_activity` (free bonus) | **Yes (LA/SF/SD)** | Socrata/CSV permit records (§2C) | free_auto |
| `lien` (free bonus) | **Partial** | UCC via SOS bizfile (free, manual); real-property liens = per-county/paid | free_manual / paid_only |
| `ownership` / equity context | **Yes (partial)** | Assessor roll: assessed value, use code, situs (§2A). Owner name/mailing, sale price, true equity = paid | free_auto (partial) |

**Rule:** never tag a property with a distress category unless the source actually supports it. If only a paid source can confirm it, tag it `paid_only` and do not assert the distress state from free data alone.

---

## 6. Recommended execution order (per subject property, default LA)

1. Resolve county endpoints (§1) — for LA, use the known set.
2. Assessor pull (§2A): APN, assessed value, situs, use code. Resolve address↔APN (§3).
3. Tax-defaulted check (§2B): is this APN on any current/upcoming tax-defaulted list? → `tax_delinquent`/`auction`.
4. Permits + violations (§2C, LA/SF/SD only): recent violations → `code_violation`/`vacant` proxy; permits → `permit_activity`.
5. UCC lien check (§2D, manual): owner-name search on SOS bizfile → partial `lien`.
6. Distress-notice manual pass (§2E/§2F): optional, human-driven, low-volume; note candidates for `pre_foreclosure`/`foreclosure`/`probate`, flag as `free_manual` + low confidence until parcel-confirmed.
7. Emit a per-property record with category tags + `source_tier` + source URLs. Mark everything paid-only (skip-trace, statewide NOD/NTS, probate-at-scale, parcel vacancy, absentee/equity) explicitly as **not covered by the free stack.**

---

## 7. How to extend to all 58 counties

- **The pattern is fixed; only the endpoints change.** Build a per-county config registry keyed on county name, each row holding: assessor FeatureServer URL + field-name map (`apn`, `owner`, `situs`), recorder URL (manual), tax-auction URL + platform enum (`bid4assets`|`govease`|`self_pdf`|`self_xlsx`), court portal URL (manual), and city open-data URL (or `null`).
- **Bootstrap the registry from two directories:** the SCO auction page (`sco.ca.gov/ardtax_public_auction.html`) gives all 58 tax-collector URLs; the BOE assessors page (`boe.ca.gov/proptaxes/assessors.htm`) gives all 58 assessor URLs. Script the initial crawl of both to populate rows, then hand-verify each assessor's `?f=json` schema.
- **Expect uneven coverage:** roughly half of counties strip owner from the public REST layer; small/rural counties may expose only a click-only viewer or a manual file-request (e.g. San Bernardino shapefile) — mark those `manual_only`. Only LA/SF/SD have permit+violation APIs; leave `code_violation`/`permit_activity` null elsewhere until a source is found (check catalog.data.gov per city).
- **Freshness discipline:** tax-auction and Power-to-Sell files are auction-timed and their URLs are often date-stamped — store a "re-discover" flag, not a hardcoded path, and poll the county tax page monthly.
- **Never let the extension change the legal rules in §4** — the same ToS/CAPTCHA/DPPA/GLBA/FCRA/TCPA boundaries apply identically in all 58 counties.
