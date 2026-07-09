/**
 * US government open-data source registry (server-safe, pure data — no I/O, no
 * scrapers). This is the honest map of what FREE government property data
 * Lotline can pull per state, and what is only available from a PAID
 * aggregator. It powers the /coverage directory page and documents the
 * integration surface for the resolver's public-records channel.
 *
 * Every url is a real, cited government or open-data endpoint drawn from the
 * research in research/US_PROPERTY_DATA_SOURCES.md and
 * research/CA_PROPERTY_DATA_SOURCES.md. NOTHING here is invented, and nothing
 * here fetches — the registry is a directory, not a crawler. Wiring a live
 * per-county pull is a separate, deliberate step.
 *
 * The brutal-honesty rule this file encodes:
 *   FREE + AUTOMATABLE  = assessor/parcel GIS (ArcGIS REST / Socrata / CKAN /
 *                         bulk CSV) and some tax-sale lists.
 *   NOT FREE-AUTOMATABLE = foreclosure notices (NOD/NTS/trustee), probate, and
 *                          most recorder/lien data — per-county, ToS-gated, or
 *                          paid aggregator only.
 */

/** How a source is accessed — drives the "automatable?" story on /coverage. */
export type GovAccess =
  | "api" // documented REST/JSON API (not Socrata/ArcGIS specifically)
  | "socrata" // Socrata SODA REST API (SoQL, $where/$limit/$offset)
  | "arcgis" // Esri ArcGIS REST FeatureServer/MapServer /query
  | "ckan" // CKAN datastore_search API
  | "csv" // bulk file download (CSV/XLSX/shapefile/FTP), scriptable
  | "search" // human-facing search UI / PDF list — scrape-only, no clean API
  | "gated"; // ToS/login/CAPTCHA/registration-gated — not automatable free

/** The kind of government record a source exposes. */
export type GovSourceKind =
  | "assessor" // parcel/assessment open data (owner/value where published)
  | "tax_sale" // tax-defaulted / tax-lien / struck-off auction lists
  | "recorder" // deed / grantor-grantee / lien index
  | "probate" // probate / estate court records
  | "foreclosure" // mortgage foreclosure / trustee-sale notices
  | "portal" // statewide open-data / GIS catalog
  | "notes"; // context (e.g. "no statewide feed exists")

export interface GovSource {
  /** Short human name; links to `url` in the UI. */
  name: string;
  kind: GovSourceKind;
  /** Real government/open-data URL. */
  url: string;
  /** What you actually get. */
  data: string;
  access: GovAccess;
  /** true = genuinely free to obtain the data (viewing/bulk), no paywall. */
  free: boolean;
  /**
   * true = free AND cleanly automatable (documented API or stable bulk file).
   * false when free-but-human-only (search UI / PDF / ToS-gated).
   */
  automatable: boolean;
  /**
   * true = ACTUALLY WIRED and live-fetched by Lotline right now (see
   * src/lib/providers/gov-live.ts + /api/gov-record). Four county sources are
   * wired today — Cook IL, LA CA, Maricopa AZ, Miami-Dade FL; every other
   * entry is directory-only (documented, not fetched).
   */
  wired?: boolean;
  /** Geographic reach of THIS source. */
  coverage: string;
  /** The honest catch. */
  caveat: string;
}

export interface StateCoverage {
  /** USPS two-letter code, or "US" for the federal/national cluster. */
  code: string;
  name: string;
  /** Which multi-state research cluster this state belongs to. */
  cluster: string;
  /** One-line honest summary of the free-data situation in this state. */
  summary: string;
  sources: GovSource[];
  /**
   * Data types that are effectively paid-only or per-county-human-only in this
   * state — what Lotline CANNOT get free & automatable here.
   */
  paidOnly: string[];
}

/* ─────────────────────────────────────────────────────────────────────────
 * The registry. Ordered roughly by data strength (CA first — it is the
 * built-out home state — then by cluster).
 * ───────────────────────────────────────────────────────────────────────── */

const CA: StateCoverage = {
  code: "CA",
  name: "California",
  cluster: "West (home state)",
  summary:
    "58 independent county assessor/recorder/court/tax-collector shops — no unified anything. LA County parcel + assessed value is LIVE-wired in Lotline via the Assessor portal API (owner name legally absent statewide — Gov Code §7928.205). Free & automatable = county assessor open data (LA County + DataSF are the gold standard) plus tax-defaulted auction lists. NOD/NTS foreclosure notices and probate are free but human-only (ToS/CAPTCHA/per-county); deduped statewide distress + owner phone are paid.",
  sources: [
    {
      name: "LA County Assessor Portal API (search + parceldetail)",
      kind: "assessor",
      url: "https://portal.assessor.lacounty.gov/",
      data: "LIVE-WIRED in Lotline: address → AIN via /api/search, then /api/parceldetail returns current-roll land + improvement assessed value, base year, use type, sqft, year built. Queried by address at /api/gov-record.",
      access: "api",
      free: true,
      automatable: true,
      wired: true,
      coverage: "LA County (2.4M parcels)",
      caveat:
        "Keyless and fast (~0.3s/call) but undocumented/internal to the Assessor web app — can change without notice. OWNER NAME and MAILING ADDRESS are NOT returned by ANY keyless CA endpoint (Gov Code §7928.205): you get parcel + assessed value + sale history, never who owns it by name.",
    },
    {
      name: "LA County Assessor Open Data Hub",
      kind: "assessor",
      url: "https://data.lacounty.gov/pages/assessor-hub-site",
      data: "Full annual roll 2006-present, 2.4M parcels: APN, land/improvement/total assessed value, use code, situs + monthly parcel-change feed",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "LA County",
      caveat: "Owner name + mailing address stripped (privacy); no last-sale price — assessed value is a proxy only.",
    },
    {
      name: "DataSF — Assessor Secured Property Tax Rolls",
      kind: "assessor",
      url: "https://data.sfgov.org/Housing-and-Buildings/Assessor-Historical-Secured-Property-Tax-Rolls/wv5m-vpq2",
      data: "Secured roll FY2007-08-present: APN, situs, assessed land/improvement value, class/use, year built, area, units",
      access: "socrata",
      free: true,
      automatable: true,
      coverage: "San Francisco City & County",
      caveat: "Owner name/mailing not included; no sale price/date. Annual (~August) refresh.",
    },
    {
      name: "CA State Controller — Public Auctions & Bidder Info",
      kind: "tax_sale",
      url: "https://www.sco.ca.gov/ardtax_public_auction.html",
      data: "Statewide directory linking all 58 county tax-collector tax-defaulted auction pages (RTC 3691/3700.5/3702)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "CA-wide (index only)",
      caveat: "Index, not data — SCO hosts no parcel lists. Tax-DEFAULTED only, NOT mortgage NOD/NTS.",
    },
    {
      name: "Bid4Assets — CA county tax-sale storefronts",
      kind: "tax_sale",
      url: "https://www.bid4assets.com/county-tax-sales",
      data: "Per-county parcel tables: APN, situs, min/opening bid, assessed value (25+ CA counties)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Multi-county (dominant CA platform)",
      caveat: "Viewable without login; ToS discourages scraping; auction-timed (list appears weeks before sale). Bidding needs deposit.",
    },
    {
      name: "Riverside County — Power-to-Sell Inventory",
      kind: "tax_sale",
      url: "https://countytreasurer.org/inventory-all-tax-defaulted-property",
      data: "ENTIRE county tax-defaulted inventory as .xlsx + .pdf + public ArcGIS webapp",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Riverside County (gold-standard format)",
      caveat: "File URL is date-stamped and changes yearly — re-discover each cycle, don't hardcode.",
    },
    {
      name: "DataSF — Violations by Address (code enforcement)",
      kind: "assessor",
      url: "https://data.sfgov.org/Housing-and-Buildings/violations-by-address/sdcq-kxmx",
      data: "Code/building violations + inspector comments keyed to address (distress signal)",
      access: "socrata",
      free: true,
      automatable: true,
      coverage: "San Francisco",
      caveat: "City of SF only. Default 1,000 rows/request — page via $limit/$offset.",
    },
    {
      name: "San Diego Open Data — code enforcement + permits",
      kind: "assessor",
      url: "https://data.sandiego.gov/datasets/code-enforcement-violations/",
      data: "Code-enforcement cases + development permits as direct public-domain CSVs (seshat.datasd.org)",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "City of San Diego",
      caveat: "Zero-auth bulk CSV, but cataloged code-enforcement table skews 2015-2018 — verify a current-cases companion.",
    },
    {
      name: "CA Secretary of State — bizfile UCC Search",
      kind: "recorder",
      url: "https://bizfileonline.sos.ca.gov/search/ucc",
      data: "Statewide UCC lien filings + free image copies (the one true statewide free lien search)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "CA statewide",
      caveat: "UCC/business/personal-property liens only — NOT real-property mechanics/FTB/EDD liens. No bulk API.",
    },
    {
      name: "capublicnotice.com (CNPA) — probate + trustee-sale notices",
      kind: "probate",
      url: "https://www.capublicnotice.com/",
      data: "Statewide newspaper public notices: probate/estate filings + Notice of Trustee Sale, full text (decedent, case #, TS#, APN)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "CA-wide (all 58 counties)",
      caveat: "Free to search, but ToS-gated human UI, no API; names a person/notice, rarely a street address — must assessor-match.",
    },
    {
      name: "County recorder grantor/grantee indexes (NOD/NTS, deeds)",
      kind: "foreclosure",
      url: "https://cr.occlerkrecorder.gov/RecorderWorksInternet/",
      data: "Recorded NOD/NTS + deed/transfer index by name/APN (Orange County shown; all 58 separate)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (58 recorders)",
      caveat: "Index-only behind disclaimer; document images pay-per-page; no REST API/bulk. Core blocker for free NOD/NTS + sale price.",
    },
  ],
  paidOnly: [
    "Deduped statewide mortgage-foreclosure NOD/NTS + REO → PropertyRadar/ForeclosureRadar (CA-native), ATTOM",
    "Probate at scale (court-file pull + assessor match) → PropertyRadar / US Probate Leads / DataTree",
    "Owner phone / email (skip-trace, GLBA/DPPA/TCPA-bound) → BatchData / Tracerfy / Datazapp",
    "Statewide owner + mailing (absentee) + last-sale price + true equity → ParcelQuest / Regrid / ReportAllUSA",
    "Parcel-level vacancy → Regrid (HUD/USPS free tier is tract-aggregate, gov/nonprofit-only, no commercial use)",
  ],
};

const TX: StateCoverage = {
  code: "TX",
  name: "Texas",
  cluster: "Texas & Florida",
  summary:
    "County-appraisal-district (CAD) state, 254 CADs, no statewide roll API. Free & automatable = large-county CAD ArcGIS Hub/REST (Harris, Tarrant, Collin, Fort Bend, Travis) with parcels+owner+value, plus TxGIO statewide bulk parcels and the sparse-but-real data.texas.gov Socrata portal. Non-judicial foreclosure = substitute-trustee postings, the least-automatable free data here.",
  sources: [
    {
      name: "Texas CAD ArcGIS Hub / REST (Harris, Tarrant, Collin, Fort Bend, Travis)",
      kind: "assessor",
      url: "https://gis-tad.opendata.arcgis.com/",
      data: "Parcel geometry + owner + situs + appraised/market value + land use; big counties expose full attribute tables (Tarrant TAD shown)",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Per-county (larger CADs only)",
      caveat: "No single statewide API. Harris (HCAD) also offers bulk appraisal text files. Smaller CADs are human-only search.",
    },
    {
      name: "TxGIO / TNRIS DataHub — statewide parcels",
      kind: "portal",
      url: "https://data.geographic.texas.gov/",
      data: "Statewide parcel layer normalized to a common schema (owner, land use, value, location) compiled from CADs",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Statewide (participating CADs)",
      caveat: "Not a single 'final' version — each county updates on its own schedule; good bulk baseline, weak on currency.",
    },
    {
      name: "Texas Open Data Portal (Socrata SODA)",
      kind: "portal",
      url: "https://data.texas.gov/",
      data: "State-agency + some CAD operational datasets (e.g. CCAD protest data) via genuine SODA REST API",
      access: "socrata",
      free: true,
      automatable: true,
      coverage: "Statewide portal (sparse on core rolls)",
      caveat: "Real, automatable API — but holds little of the parcel/roll data you want; that lives on the county CAD sites.",
    },
    {
      name: "County Clerk foreclosure (substitute-trustee) & tax struck-off/resale lists",
      kind: "foreclosure",
      url: "https://www.tarrantcountytx.gov/en/county-clerk/real-estate-records/foreclosures.html",
      data: "Notices of substitute-trustee sale (non-judicial, filed 21 days before first-Tuesday sale) + tax struck-off/resale lists",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (254 counties, no standard)",
      caveat: "Wildly inconsistent: HTML tables, PDF dumps, even a courthouse clipboard. No API/uniform feed — least-automatable free data here.",
    },
  ],
  paidOnly: [
    "No free statewide API for foreclosures — substitute-trustee postings are per-county PDFs/HTML (human-only, ToS-gray)",
    "No free automatable tax struck-off / resale list — per-county tax-office/constable pages, RealAuction (ToS-gated)",
    "No free probate lead feed — per-county courts, mostly human-only",
    "Normalized statewide owner+value+distress → PropertyRadar / ATTOM / DataTree / Regrid / ReportAll",
  ],
};

const FL: StateCoverage = {
  code: "FL",
  name: "Florida",
  cluster: "Texas & Florida",
  summary:
    "Strong open-data state: Miami-Dade's Property Appraiser FeatureServer (owner + folio + mailing address by address) is LIVE-wired in Lotline, a single statewide ArcGIS FeatureServer covers all 67 counties' parcels+owner+value, and the DOR NAL/SDF flat files give statewide SALE PRICES for free. But the distress layer — Clerk foreclosure/probate dockets and RealAuction tax-deed/foreclosure auctions — is per-county human-only or ToS-gated.",
  sources: [
    {
      name: "Miami-Dade Property Appraiser — PaGISView (ArcGIS Online FeatureServer)",
      kind: "assessor",
      url: "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/PaGISView_gdb/FeatureServer/0",
      data: "LIVE-WIRED in Lotline: OWNER NAME, folio (parcel), situs + owner MAILING address, last sale date/price, queryable directly by street address (TRUE_SITE_ADDR prefix match). Queried at /api/gov-record.",
      access: "arcgis",
      free: true,
      automatable: true,
      wired: true,
      coverage: "Miami-Dade County (~900k parcels)",
      caveat:
        "HONEST GAP: ASSESSED_VAL_CUR is currently null county-wide (the 2026 roll certifies in fall), so assessed value comes back null today — the only money figure is the last SALE price. Address match is a literal uppercase LIKE prefix (numeric streets, e.g. '8950 SW 74 CT'); a wrong street type returns zero rows, never a guess.",
    },
    {
      name: "Florida Statewide Cadastral (all 67 counties)",
      kind: "assessor",
      url: "https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer",
      data: "Statewide parcels joined to the DOR NAL roll: owner, situs, legal, land use, just/assessed value, sale info — ~10.8M parcels",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide (67 counties)",
      caveat: "Annual (Aug) refresh + minor maintenance — NOT real-time; values lag the live county roll. No key, 2000/page cap.",
    },
    {
      name: "Florida DOR — Assessment Roll (NAL/SDF/NAP flat files)",
      kind: "assessor",
      url: "https://floridarevenue.com/property/Pages/DataPortal_RequestAssessmentRollGISData.aspx",
      data: "Official per-county rolls: NAL (parcel+owner+value), SDF (arms-length sale price/date), NAP (personal property)",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Statewide, per-county files",
      caveat: "Large fixed-width files, documented but non-trivial layout; a year behind for finalized rolls. Best free statewide SALE PRICES.",
    },
    {
      name: "Florida GIS Open Data Portal (FGIO)",
      kind: "portal",
      url: "https://www.floridagio.gov/datasets/FGIO::florida-statewide-parcels/about",
      data: "Human-facing hub for statewide parcels (CSV/GeoJSON/Shapefile/KML) + links to all 67 property-appraiser sites",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide",
      caveat: "Convenience over the same REST endpoint; same annual-lag caveat.",
    },
    {
      name: "FL Clerk of Court — foreclosure & probate dockets",
      kind: "probate",
      url: "https://www.flclerks.com/page/HDI_Probate_Records",
      data: "Civil mortgage-foreclosure dockets (lis pendens, judgments) + probate estate cases — the real motivated-seller/inherited leads",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (67 clerks, different systems)",
      caveat: "Human-only per Florida's 14-level access matrix; probate inventories/accountings are CONFIDENTIAL. No bulk API.",
    },
    {
      name: "RealAuction — FL tax-deed & mortgage-foreclosure auctions",
      kind: "foreclosure",
      url: "https://www.realauction.com/",
      data: "Upcoming tax-deed / foreclosure sale properties: parcel, opening bid, sale date, assessed value (county.realtaxdeed.com / .realforeclose.com)",
      access: "gated",
      free: true,
      automatable: false,
      coverage: "Per-county (most large FL counties)",
      caveat: "Calendar/list viewable, but ToS PROHIBITS scraping; no API; bidding needs registration + deposit. THE distress list, deliberately not free-automatable.",
    },
  ],
  paidOnly: [
    "No free statewide foreclosure API — mortgage foreclosures live in per-county Clerk dockets + RealAuction (ToS-gated)",
    "No free automatable tax-deed/struck-off list — RealAuction realtaxdeed.com is view-only + registration/deposit to bid",
    "No free probate lead feed — per-county Clerk case-search, inventories statutorily confidential",
    "Normalized statewide owner+distress+skip-trace → PropertyRadar / ATTOM / DataTree / CoreLogic",
  ],
};

const GA: StateCoverage = {
  code: "GA",
  name: "Georgia",
  cluster: "Southeast (GA, NC, TN, SC)",
  summary:
    "Statewide GIS hub exists but parcel coverage is thin; the real assessor data for ~140 of 159 counties lives on qPublic.net (human-only, no API). County ArcGIS Hubs (e.g. Forsyth) are the automatable route where they exist. GSCCCA gives free statewide deeds/liens/foreclosure notices — but via a human search form only.",
  sources: [
    {
      name: "Georgia GIO statewide GIS data hub",
      kind: "portal",
      url: "https://data-hub.gio.georgia.gov/",
      data: "Statewide/agency geospatial layers; parcel coverage present but thinner/less standardized than NC/TN",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide (limited parcel coverage)",
      caveat: "No clean statewide standardized parcel service equal to NC/TN; real assessor detail is per-county on qPublic.",
    },
    {
      name: "GA county ArcGIS Hubs (e.g. Forsyth)",
      kind: "assessor",
      url: "https://geo-forsythcoga.opendata.arcgis.com/",
      data: "Per-county parcels + owner/assessment attributes via ArcGIS REST + bulk download",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Per-county (where a Hub exists)",
      caveat: "Only larger counties run a Hub; there is no single API across GA counties.",
    },
    {
      name: "qPublic.net (Schneider) — GA county assessors",
      kind: "assessor",
      url: "https://qpublic.schneidercorp.com/",
      data: "Per-county assessor records: owner, parcel, land+improvement value, sales history for ~140 of 159 counties",
      access: "search",
      free: true,
      automatable: false,
      coverage: "~140 GA counties",
      caveat: "Primary GA assessor source but a human ASP.NET search UI — no public API, scraping ToS-discouraged.",
    },
    {
      name: "GSCCCA — GA Superior Court Clerks' Cooperative Authority",
      kind: "recorder",
      url: "https://www.gsccca.org/search",
      data: "Statewide Real Estate + Lien indexes (deeds 709k+), UCC, and foreclosure/Notice-of-Sale filings; FANS alerts",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Statewide (all GA counties)",
      caveat: "Best free statewide GA deeds/liens/foreclosure source, but human search UI — no REST API; bulk feeds are paid/subscriber.",
    },
    {
      name: "GA county tax commissioner — tax-sale/delinquent lists",
      kind: "tax_sale",
      url: "https://henrycountytax.com/172/Property-for-Tax-Sale",
      data: "Judicial-in-rem & non-judicial tax sale lists, delinquent parcels, minimum bids",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (no statewide aggregation)",
      caveat: "HTML tables or PDFs; format + URL differ per county; no unified GA tax-delinquent API.",
    },
  ],
  paidOnly: [
    "Statewide standardized parcel + owner as one feed (qPublic is human-only) → Regrid / ReportAll",
    "Foreclosure/probate/tax-lien deduped + skip-trace → PropertyRadar / ATTOM",
    "GSCCCA bulk/subscriber deeds/liens/foreclosure feed (free tier is human search only)",
  ],
};

const NC: StateCoverage = {
  code: "NC",
  name: "North Carolina",
  cluster: "Southeast (GA, NC, TN, SC)",
  summary:
    "One of the strongest: a genuinely statewide standardized parcel feature service (all 100 counties) queryable via ArcGIS REST and downloadable as bulk CSV/GeoJSON/Shapefile. Foreclosure/probate is the weak column — eCourts Odyssey portal is human-only, bulk court data is a paid AOC agreement.",
  sources: [
    {
      name: "NC OneMap — statewide standardized parcels",
      kind: "assessor",
      url: "https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/MapServer",
      data: "Statewide parcels for all 100 counties + Eastern Band of Cherokee: owner, acreage, assessed value, standardized fields",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide (100 counties)",
      caveat: "Standardized snapshot — freshest attributes still come from each county assessor GIS. 5000-row cap requires paging.",
    },
    {
      name: "NC OneMap Hub — bulk parcel downloads",
      kind: "portal",
      url: "https://www.nconemap.gov/pages/parcels",
      data: "Statewide parcels + county source data, bulk CSV/GeoJSON/Shapefile/KML + WMS/WFS API links",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide",
      caveat: "Also mirrored on ArcGIS Hub. Convenience over the REST service above.",
    },
    {
      name: "NC Judicial Branch — eCourts Portal (Odyssey)",
      kind: "probate",
      url: "https://www.nccourts.gov/help-topics/court-records",
      data: "Case records incl. foreclosures, evictions, partitions, estates/probate at clerk of superior court",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Statewide rollout in progress (not all 100 counties)",
      caveat: "Human Odyssey portal search; no public API; bulk data via NC AOC is a paid/agreement process.",
    },
  ],
  paidOnly: [
    "Foreclosure / probate / eviction at scale (eCourts is human-only) → PropertyRadar / ATTOM",
    "NC AOC bulk court-data agreement (portal is free but bulk is paid/restricted)",
    "Owner phone/email skip-trace → BatchData / PropStream",
  ],
};

const TN: StateCoverage = {
  code: "TN",
  name: "Tennessee",
  cluster: "Southeast (GA, NC, TN, SC)",
  summary:
    "Strong: a statewide parcel feature service (86 counties) via ArcGIS Hub with bulk CSV/GeoJSON/Shapefile plus a queryable REST FeatureServer. Values may need joining to Comptroller assessment data. Delinquent tax sales and probate sit in county chancery/circuit courts — free but per-county human-only.",
  sources: [
    {
      name: "State of Tennessee Downloadable GIS Data (Comptroller parcels)",
      kind: "assessor",
      url: "https://tn-tnmap.opendata.arcgis.com/",
      data: "Statewide parcel boundaries + real-property info for 86 counties; links to Comptroller property values",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide (86 counties)",
      caveat: "Attribute richness varies by county; assessed values may need joining to Comptroller data. Portal is the automatable path.",
    },
    {
      name: "TN Comptroller — Property Assessment / Property Viewer",
      kind: "assessor",
      url: "https://comptroller.tn.gov/office-functions/pa.html",
      data: "Property values, owner name, parcel ID by county",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Statewide",
      caveat: "The value-lookup viewer (tnmap.tn.gov/assessment) is human-facing; automatable path is the GIS parcel feature service.",
    },
    {
      name: "TN county Chancery Court Clerk & Master — delinquent tax sales",
      kind: "tax_sale",
      url: "https://chanceryclerkandmaster.nashville.gov/fees/property-tax-schedule/",
      data: "Delinquent property tax sale lists & schedules (Davidson, Shelby, Rutherford, Sullivan, etc.)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county",
      caveat: "HTML pages / PDF sold-property lists; no statewide TN tax-sale API. Foreclosure/probate likewise per-county.",
    },
  ],
  paidOnly: [
    "Delinquent tax-sale / foreclosure / probate deduped statewide → PropertyRadar / ATTOM",
    "Statewide owner+value in one normalized feed (values fragmented across counties) → Regrid / ReportAll",
  ],
};

const SC: StateCoverage = {
  code: "SC",
  name: "South Carolina",
  cluster: "Southeast (GA, NC, TN, SC)",
  summary:
    "No unified statewide parcel service — SCDNR's hub explicitly says 'Parcel Data | contact the county.' Parcels are strong but strictly per-county ArcGIS Hubs (Richland, Spartanburg, etc.). Foreclosures (Master-in-Equity), Public Index, and probate are all human-only per-county.",
  sources: [
    {
      name: "SC county GIS open-data portals (Richland, Spartanburg, etc.)",
      kind: "assessor",
      url: "https://spartanburg-county-open-data-spartco.hub.arcgis.com/",
      data: "Per-county parcels, addresses, zoning, tax districts + assessor value fields via ArcGIS REST FeatureServer",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Per-county (larger counties well covered)",
      caveat: "No single SC statewide endpoint — enumerate counties. Some SC counties are on qPublic (human-only).",
    },
    {
      name: "SCDNR GIS Open Data hub",
      kind: "portal",
      url: "https://data-scdnr.opendata.arcgis.com/",
      data: "Statewide environmental/agency layers (explicitly NOT parcels)",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide (non-parcel)",
      caveat: "Confirms SC has NO statewide parcel service — the parcels entry says 'contact the county.'",
    },
    {
      name: "SC Judicial Branch — Public Index + Master-in-Equity",
      kind: "foreclosure",
      url: "https://www.sccourts.org/case-records-search/",
      data: "Civil case index incl. foreclosures (heard by county Master-in-Equity) + county probate estate search",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Statewide index, per-county detail",
      caveat: "Human search UI only, no bulk/API. Foreclosure-sale lists posted per county as HTML/PDF; probate is county-run.",
    },
  ],
  paidOnly: [
    "Statewide standardized parcel + owner (no statewide service) → Regrid / ReportAll",
    "Foreclosure (Master-in-Equity) / probate deduped → PropertyRadar / ATTOM",
  ],
};

const AZ: StateCoverage = {
  code: "AZ",
  name: "Arizona",
  cluster: "Southwest (AZ, NV, CO)",
  summary:
    "Maricopa County is the single strongest free source in the Southwest: the Assessor GIS ArcGIS parcel layer (owner + APN + mailing + Full Cash Value, keyless) is LIVE-wired in Lotline, plus free bulk ZIP/CSV downloads. AZ is a tax-lien state with per-county CP lists, and trustee-sale (non-judicial foreclosure) reports are published as scrapeable HTML by trustee law firms. Probate is form-only and explicitly walled off from the eAccess bulk portal.",
  sources: [
    {
      name: "Maricopa County Assessor GIS — Parcels layer (ArcGIS REST, keyless)",
      kind: "assessor",
      url: "https://gis.mcassessor.maricopa.gov/arcgis/rest/services/MaricopaDynamicQueryService/MapServer/3",
      data: "LIVE-WIRED in Lotline: OWNER NAME, APN, situs address, owner MAILING address, and current Full Cash Value, queried by indexed street-number + street-name. Queried by address at /api/gov-record.",
      access: "arcgis",
      free: true,
      automatable: true,
      wired: true,
      coverage: "Maricopa County (Phoenix metro, ~1.8M parcels)",
      caveat:
        "Keyless — unlike the mcassessor.maricopa.gov JSON API below, which needs a token issued only by email (NOT wired for that reason). Match the indexed PHYSICAL_STREET_NUM/NAME fields (~1.6s); a leading-wildcard LIKE full-scans (~6s). SALE_DATE/PRICE fields exist but are sparse/null for many parcels.",
    },
    {
      name: "Maricopa County Assessor — Data Downloads (bulk)",
      kind: "assessor",
      url: "https://www.mcassessor.maricopa.gov/page/data_sales/",
      data: "Free bulk CSV/ZIP: Secured Master (parcel, OWNER, address, VALUATIONS), Residential/Commercial masters, Sales Affidavits (grantor/grantee/PRICE)",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Maricopa County (~1.8M parcels)",
      caveat: "Direct arcgis.com item/data URLs — fully scriptable. Provided 'as is'; you format the raw files yourself.",
    },
    {
      name: "Maricopa County Assessor — REST API",
      kind: "assessor",
      url: "https://www.mcassessor.maricopa.gov/file/home/MC-Assessor-API-Documentation.pdf",
      data: "Property/parcel/subdivision/ownership/valuation via JSON REST (Python wrapper 'mcaapi' exists)",
      access: "api",
      free: true,
      automatable: true,
      coverage: "Maricopa County",
      caveat: "Free but requires a token by email request (not instant self-serve). Bulk is better via the Data Downloads ZIPs.",
    },
    {
      name: "Maricopa County GIS Open Data (ArcGIS Hub)",
      kind: "portal",
      url: "https://data-maricopa.opendata.arcgis.com/",
      data: "Parcels/points/subdivisions + all Assessor tabular datasets; DCAT/OGC catalog feeds for automated discovery",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Maricopa County",
      caveat: "Some datasets are large 'CSV Collection' type; cross-check the 'Data Updated' date.",
    },
    {
      name: "AZ trustee-sale (foreclosure) reports — trustee law firms",
      kind: "foreclosure",
      url: "https://fs.tblaw.com/sales/PendingSalesAz.aspx",
      data: "Notice of Trustee's Sale pending/results: property, sale date, trustee, TS# (Tiffany & Bosco; logs.com is the other big one)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Statewide-ish via the big trustee firms",
      caveat: "AZ is non-judicial — firm reports are the de-facto pipeline. Stable HTML but not an API; 'On Hold' entries common.",
    },
    {
      name: "AZ per-county tax-lien (CP) lists — Treasurer parcel-inquiry apps",
      kind: "tax_sale",
      url: "https://www.to.pima.gov/taxLienSale/",
      data: "Delinquent tax-lien certificate (CP) lists: parcel, owner, amount; over-the-counter unsold-lien lists",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (15 AZ counties)",
      caveat: "AZ is a tax-lien state (16% max); format varies wildly by county; some run scrapeable Azure 'parcelinquiry' apps.",
    },
    {
      name: "Maricopa Superior Court — Probate docket search",
      kind: "probate",
      url: "https://www.superiorcourt.maricopa.gov/docket/ProbateCourtCases/caseSearch.asp",
      data: "Probate case info: parties, case number, docket, hearing calendar",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Maricopa Superior Court",
      caveat: "Form-only, no API. Probate is EXPLICITLY EXCLUDED from the AZ statewide eAccess bulk portal — hardest AZ category to automate.",
    },
  ],
  paidOnly: [
    "Multi-county AZ owner+value+lien+foreclosure+probate as one feed → PropertyRadar / ATTOM / DataTree",
    "Probate lead lists as structured/bulk data (courts are form-only) → US Probate Leads / PropertyRadar filter",
    "Deduped tax-lien/trustee-sale lists across all 15 counties (free lists exist but inconsistent) → paid vendors",
  ],
};

const NV: StateCoverage = {
  code: "NV",
  name: "Nevada",
  cluster: "Southwest (AZ, NV, CO)",
  summary:
    "Weakest in the cluster: Clark County exposes a free ArcGIS FeatureServer but it carries only parcel ID + address + lat/lon — NO owner or value. Owner/value is human-only via the OpenWeb viewer, and the statewide parcel layer is legally locked down by NRS 250. NV is a tax-DEED state; probate is a form-only portal.",
  sources: [
    {
      name: "Clark County NV Parcel Data — ArcGIS FeatureServer",
      kind: "assessor",
      url: "https://services.arcgis.com/5BYw7o0uNAgcAttE/ArcGIS/rest/services/Clark_County_Boundary_Data/FeatureServer/2",
      data: "Parcel polygons with PARCEL_ID, address, lat/lon, FIPS — NO owner name, NO assessed value",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Clark County (incl. Las Vegas)",
      caveat: "Geometry + address only. Max 2000/req, page by resultOffset. Statewide NV layer is non-exportable per NRS 250.",
    },
    {
      name: "Clark County NV OpenWeb / Assessor viewer (owner + value)",
      kind: "assessor",
      url: "https://maps.clarkcountynv.gov/openweb/",
      data: "Assessor parcel detail incl. owner + valuation, Treasurer info, Recorder document images",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Clark County",
      caveat: "Human-only viewer, no API — this is the gap the free FeatureServer does not fill (owner/value effectively human-only).",
    },
    {
      name: "Clark County NV Treasurer — Real Property Tax (Trustee) Auction",
      kind: "tax_sale",
      url: "https://treasurer.clarkcountynv.gov/auction/Auction/AuctionList",
      data: "Delinquent real-property tax trustee auction parcel lists: parcel, address, minimum bid (also on Bid4Assets)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Clark County",
      caveat: "NV is a tax-DEED (not tax-lien) state — auctions convey deeds, held periodically. Human-only page + PDF lists.",
    },
    {
      name: "Nevada Eighth Judicial District (Clark) — Court/probate portal",
      kind: "probate",
      url: "https://www.clarkcountycourts.us/departments/clerk/records-search-and-viewing/",
      data: "Case records incl. probate (1990-present searchable online); party/docket info",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Eighth Judicial District (Clark County)",
      caveat: "Form-only; document viewing may require registration. No automation-friendly endpoint.",
    },
  ],
  paidOnly: [
    "Clark County owner + assessed value in bulk (free FeatureServer omits it) → ATTOM / DataTree / PropertyRadar",
    "Statewide NV parcel geometry with attributes (non-exportable per NRS 250) → paid/vendor product",
    "Probate lead lists (Clark form-only) → US Probate Leads / PropertyRadar",
  ],
};

const CO: StateCoverage = {
  code: "CO",
  name: "Colorado",
  cluster: "Southwest (AZ, NV, CO)",
  summary:
    "Denver and Jefferson County run free ArcGIS Hub portals with parcels + assessor attributes (owner, value, use) queryable via REST and downloadable — automatable per county. Statewide geoportal aggregates unevenly. Tax-lien auctions (SRI/Zeus, coloradotaxsale, RealAuction) and county Public Trustee foreclosure lists are viewable but have no bulk API.",
  sources: [
    {
      name: "Denver Open Data Catalog (ArcGIS Hub) — Parcels",
      kind: "assessor",
      url: "https://opendata-geospatialdenver.hub.arcgis.com/",
      data: "City & County of Denver parcels + assessor attributes (schedule number, owner, land/improvement value, use)",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "City/County of Denver (consolidated)",
      caveat: "'Not survey quality.' Denver is a single consolidated jurisdiction — other CO metro counties are separate portals.",
    },
    {
      name: "Jefferson County CO Open Data (ArcGIS Hub)",
      kind: "assessor",
      url: "https://data-jeffersoncounty.opendata.arcgis.com/",
      data: "Parcels by lot (~220k+ address points) + assessor property attributes via ArcGIS REST + download",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Jefferson County",
      caveat: "Confirm which fields (owner/value) are in the public FeatureServer vs. the Assessor's own off-portal site.",
    },
    {
      name: "Colorado Geospatial Portal (statewide)",
      kind: "portal",
      url: "https://geodata.colorado.gov/",
      data: "State agency + partner spatial datasets; aggregates some county layers",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide aggregation (uneven parcel coverage)",
      caveat: "No unified statewide owner+value parcel feed — you still assemble county by county underneath.",
    },
    {
      name: "Colorado county tax-lien auctions — SRI/Zeus + RealAuction",
      kind: "tax_sale",
      url: "https://www.zeusauction.com/",
      data: "Delinquent tax-lien sale lists per county (parcel, amount owed); Denver at denver.coloradotaxsale.com",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (64 counties, vendor-fragmented)",
      caveat: "Lists viewable without login but NO bulk API; SRI/Zeus vs coloradotaxsale vs RealAuction = a per-county scraper matrix.",
    },
    {
      name: "Colorado county Public Trustee foreclosure lists",
      kind: "foreclosure",
      url: "https://www.weld.gov/Government/Departments/Treasurer-Public-Trustee/Public-Trustee/Foreclosure-Reports",
      data: "Pre-Sale, Election & Demand, Final Sale lists (property, borrower, sale date) — Weld, Larimer, El Paso, Adams, etc.",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county Public Trustee",
      caveat: "Human-only web pages / PDF reports per county; no unified statewide feed; some are PDF-only.",
    },
  ],
  paidOnly: [
    "Multi-county CO owner+value+lien+foreclosure as one feed → PropertyRadar / ATTOM / DataTree",
    "Deduped tax-lien / trustee-sale lists across all 64 counties (vendor-fragmented free) → paid vendors",
  ],
};

const OH: StateCoverage = {
  code: "OH",
  name: "Ohio",
  cluster: "Midwest / Rust-Belt (OH, IL, MI, PA)",
  summary:
    "88 independent county auditors, no statewide roll API. Franklin County (Columbus) is best-in-class: direct FTP full-parcel CSV + an ArcGIS parcel FeatureServer, both free. Delinquent/forfeited-land lists and sheriff-sale foreclosure listings are free but per-county human-only (HTML/PDF, some on RealAuction-style portals).",
  sources: [
    {
      name: "Franklin County (Columbus) OH Auditor — FTP + Open Data",
      kind: "assessor",
      url: "https://auditor.franklincountyohio.gov/Auditor/FTP",
      data: "Full Parcel CSV (property, tax, value) via direct FTP (no key) + monthly arm's-length sales dashboard",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Franklin County",
      caveat: "Best-in-class OH county for bulk. Most of OH's other 87 auditors are per-county web search.",
    },
    {
      name: "Franklin County OH ArcGIS Parcel FeatureServer",
      kind: "assessor",
      url: "https://gis.franklincountyohio.gov/hosting/rest/services/ParcelFeatures/Parcel_Features/FeatureServer",
      data: "Parcel geometry + attributes (LGIM parcel publishing feature class)",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Franklin County",
      caveat: "REST /query paginated by resultOffset. Attribute richness varies vs the CSV; join on parcel id if needed.",
    },
    {
      name: "Ohio Dept. of Taxation — Residential Sales Data by County",
      kind: "portal",
      url: "https://tax.ohio.gov/wps/portal/gov/tax/researcher/tax-analysis/tax-data-series/real-property/residential-sales-data",
      data: "Residential property sales data by county (historical spreadsheets)",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Statewide OH (aggregated by county)",
      caveat: "Aggregate/analysis data, not individual parcel owner records.",
    },
    {
      name: "Ohio county Delinquent Tax & Forfeited Land lists",
      kind: "tax_sale",
      url: "https://www.co.tuscarawas.oh.us/government/auditor/delinquent_tax_list.php",
      data: "Statutorily-published delinquent land lists + forfeited-land (auditor's sale) lists",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county (each of 88 auditors)",
      caveat: "Ohio law requires twice-yearly publication, but format is wildly inconsistent county to county; no statewide feed.",
    },
    {
      name: "Ohio Sheriff Sales — county foreclosure listings",
      kind: "foreclosure",
      url: "https://sheriffsales.starkcountyohio.gov/Foreclosures.aspx",
      data: "Mortgage-foreclosure / judicial sale listings (case, address, appraisal, sale date, min bid)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county sheriff",
      caveat: "Many use RealAuction-style portals; ohiosheriffsales.com is a PRIVATE aggregator, not a gov feed. No official statewide API.",
    },
  ],
  paidOnly: [
    "Deduped OH foreclosure across all 88 counties → Ikonen Geospatial (paid REST API), PropertyRadar, ATTOM",
    "Normalized statewide owner+value (other 87 auditors are human-only) → Regrid / DataTree",
    "Apify county-property-records actor (aggregates sheriff foreclosure across 60+ portals) — paid",
  ],
};

const IL: StateCoverage = {
  code: "IL",
  name: "Illinois",
  cluster: "Midwest / Rust-Belt (OH, IL, MI, PA)",
  summary:
    "Cook County (Chicago) has the deepest free automation in the cluster: the Assessor's Socrata SODA API exposes the owner-level parcel universe, historic values, sales, and exemptions with bulk CSV. Outside Cook, other IL counties are per-county ArcGIS or paid search. Foreclosure/tax-sale is per-county (Bid4Assets/RealAuction), no statewide API.",
  sources: [
    {
      name: "Cook County Open Data Portal (Assessor datasets)",
      kind: "assessor",
      url: "https://datacatalog.cookcountyil.gov/resource/3723-97qp",
      data: "LIVE-WIRED in Lotline: Assessor Parcel Addresses (3723-97qp — owner + situs/mailing address + PIN, keyed by address) joined on PIN to Assessed Values (uzyt-m557). Queried by address at /api/gov-record. Both current through 2026.",
      access: "socrata",
      free: true,
      automatable: true,
      wired: true,
      coverage: "Cook County (Chicago)",
      caveat: "One of four live-wired county sources (with LA CA, Maricopa AZ, Miami-Dade FL). Keyless (optional app token only raises throttle). Assessed value is a fraction of market value (~10% residential / 25% commercial), NOT a sale price. Other IL counties are per-county ArcGIS/paid.",
    },
    {
      name: "Cook County Assessor Socrata API Foundry (dev docs)",
      kind: "assessor",
      url: "https://dev.socrata.com/foundry/datacatalog.cookcountyil.gov/vgzx-68gb",
      data: "Per-dataset SODA API docs: field list, sample SoQL queries, Python/JS/R snippets",
      access: "socrata",
      free: true,
      automatable: true,
      coverage: "Cook County",
      caveat: "Docs pattern applies to any Socrata dataset (swap the 4x4 id).",
    },
  ],
  paidOnly: [
    "Non-Cook IL counties as one normalized parcel+owner feed → Regrid / ReportAll / DataTree",
    "Statewide IL foreclosure / tax-sale / probate (per-county, Bid4Assets/RealAuction) → PropertyRadar / ATTOM",
  ],
};

const MI: StateCoverage = {
  code: "MI",
  name: "Michigan",
  cluster: "Midwest / Rust-Belt (OH, IL, MI, PA)",
  summary:
    "Owner-level parcel data is delegated to county ArcGIS Hubs (Macomb, Barry, Jackson, etc.) — automatable per county where owner attributes are published openly. Wayne County (Detroit) posts tax-foreclosure / forfeited-property lists, but human-only (HTML/PDF), and the auctions run through third parties.",
  sources: [
    {
      name: "Michigan GIS Open Data (statewide ArcGIS Hub)",
      kind: "portal",
      url: "https://gis-michigan.opendata.arcgis.com/",
      data: "Statewide geospatial datasets; parcel/ownership largely delegated to county hubs",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide portal (parcel data is per-county)",
      caveat: "Owner-level parcel data is NOT centralized here — go to county hubs.",
    },
    {
      name: "Michigan county parcel ArcGIS hubs (Macomb, Barry, Jackson)",
      kind: "assessor",
      url: "https://macomb-county-open-data-portal-mcmap.hub.arcgis.com/",
      data: "Parcel polygons + owner/assessment attributes per county via ArcGIS REST /query + CSV/GeoJSON export",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Per-county (each hosts own hub)",
      caveat: "Not every MI county publishes owner attributes openly; some require purchasing the assessment roll. Verify each county's layer.",
    },
    {
      name: "Wayne County (Detroit) MI Treasurer — Tax Foreclosure",
      kind: "foreclosure",
      url: "https://www.waynecountymi.gov/Government/Elected-Officials/Treasurer/Forfeited-Property-List-with-Interested-Parties",
      data: "Forfeited/tax-foreclosed property lists, delinquent tax lookup, annual auction inventory",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Wayne County",
      caveat: "HTML/PDF lists, per-parcel lookup; no official API. Auction hosted by third parties (Regrid resold the data, paid).",
    },
  ],
  paidOnly: [
    "MI counties that don't publish owner attributes openly, as one feed → Regrid / DataTree",
    "Tax-foreclosure / auction data normalized (Wayne is human-only) → Regrid (resold), PropertyRadar, ATTOM",
  ],
};

const PA: StateCoverage = {
  code: "PA",
  name: "Pennsylvania",
  cluster: "Midwest / Rust-Belt (OH, IL, MI, PA)",
  summary:
    "All 67 counties are autonomous; PASDA aggregates whatever counties contribute. Allegheny County (Pittsburgh) is best-in-class: WPRDC's CKAN datastore API gives full assessments + a foreclosure-filings dataset, plus free ArcGIS parcel layers. Sheriff/upset/judicial tax sales are per-county human-only (phila.gov, Bid4Assets, county Tax Claim Bureaus).",
  sources: [
    {
      name: "WPRDC — Allegheny County (Pittsburgh) Property Assessments",
      kind: "assessor",
      url: "https://data.wprdc.org/dataset/property-assessments",
      data: "Full parcel characteristics: land, values, sales, abatements, building characteristics + a Mortgage Foreclosure Records dataset",
      access: "ckan",
      free: true,
      automatable: true,
      coverage: "Allegheny County",
      caveat: "Best-in-class PA county — CKAN datastore_search / _sql + bulk CSV. Foreclosure dataset = court filings, not a live sheriff list.",
    },
    {
      name: "Allegheny County PA GIS Open Data (ArcGIS)",
      kind: "assessor",
      url: "https://openac-alcogis.opendata.arcgis.com/",
      data: "Parcel boundaries + property viewer (owner, link to Real Estate site) via ArcGIS REST FeatureServer",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Allegheny County",
      caveat: "Free spatial layers; the packaged 'Real Estate Data CD' ($50) is a legacy convenience — unnecessary given free WPRDC.",
    },
    {
      name: "PASDA — Pennsylvania Spatial Data Access (statewide)",
      kind: "portal",
      url: "https://www.pasda.psu.edu/",
      data: "Statewide open catalog incl. county parcel datasets (tax billing/assessment), addresses where counties contribute",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Statewide catalog (parcel data per-county contribution)",
      caveat: "All 67 counties are autonomous — PASDA aggregates what counties share; not every county's live owner data is here.",
    },
    {
      name: "PA county Upset & Judicial Tax Sales (Tax Claim Bureau)",
      kind: "tax_sale",
      url: "https://www.buckscounty.gov/1955/Upset-and-Judicial-Sales",
      data: "Upset (2+ yr delinquent) & judicial free-and-clear sale property lists under PA Real Estate Tax Sale Law",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county Tax Claim Bureau",
      caveat: "HTML/PDF lists, usually annual; no statewide API; some use Bid4Assets/GovDeals for the actual auction.",
    },
    {
      name: "Philadelphia Sheriff / Tax & Lien Sales",
      kind: "foreclosure",
      url: "https://www.phila.gov/services/property-lots-housing/foreclosure-sheriff-sales/sheriff-lien-sales/",
      data: "Mortgage (sheriff) sales + tax-delinquent lien sale property lists, opening bids (auctions on Bid4Assets)",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Philadelphia County",
      caveat: "HTML/PDF listings; no official gov API — auctions delivered through the Bid4Assets vendor UI.",
    },
  ],
  paidOnly: [
    "Non-Allegheny PA counties as one normalized parcel+owner feed → Regrid / ReportAll / DataTree",
    "Sheriff / upset / judicial tax sales deduped statewide (per-county human-only) → PropertyRadar / ATTOM",
    "Apify county-property-records actor (aggregates sheriff foreclosure across 60+ portals) — paid",
  ],
};

const US: StateCoverage = {
  code: "US",
  name: "Federal / National",
  cluster: "Federal (cross-state)",
  summary:
    "The free national layer is narrow but real: government REO listings (HUD/Fannie/Freddie/USDA/VA) are browsable but ToS-gated with no API; federal geospatial/reference data (data.gov, Census TIGER + Geocoder, OpenFEMA flood, OpenAddresses) is genuinely free and API-first. Nationwide parcel+ownership is NOT free at scale (Regrid/ReportAllUSA free tiers are view-only), and deduped national foreclosure/probate/skip-trace has no free source at all.",
  sources: [
    {
      name: "Data.gov catalog (CKAN API)",
      kind: "portal",
      url: "https://catalog.data.gov/",
      data: "Federal dataset catalog linking thousands of agency datasets incl. some parcel/property/flood layers",
      access: "ckan",
      free: true,
      automatable: true,
      coverage: "National index (underlying data varies)",
      caveat: "A catalog, not a parcel database — quality/freshness depends on the source agency.",
    },
    {
      name: "Census TIGER/Line + Geocoder API",
      kind: "portal",
      url: "https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html",
      data: "Nationwide boundaries (blocks, tracts, roads, county lines, address ranges) + free Geocoder REST (batch up to 10k)",
      access: "api",
      free: true,
      automatable: true,
      coverage: "National",
      caveat: "TIGER has NO parcel polygons and NO ownership — boundaries/roads/geocoding only. Not a substitute for assessor parcels.",
    },
    {
      name: "OpenFEMA + National Flood Hazard Layer",
      kind: "portal",
      url: "https://www.fema.gov/about/openfema/data-sets",
      data: "Flood zones (NFHL), disaster declarations, NFIP claims/policies — REST/JSON API + bulk CSV + ArcGIS REST",
      access: "api",
      free: true,
      automatable: true,
      coverage: "National",
      caveat: "Risk/overlay data, not ownership — enrich a parcel list, don't build one from it. (Lotline already wires FEMA flood zones.)",
    },
    {
      name: "OpenAddresses",
      kind: "portal",
      url: "https://openaddresses.io/",
      data: "Open address points aggregated from government sources (lat/lon + street address, sometimes parcel id)",
      access: "csv",
      free: true,
      automatable: true,
      coverage: "Wide but uneven (rural gaps)",
      caveat: "Addresses only — no ownership or valuation; coverage gaps in rural counties.",
    },
    {
      name: "County Assessor / GIS ArcGIS REST (per-county pattern)",
      kind: "assessor",
      url: "https://developers.arcgis.com/rest/services-reference/enterprise/query-feature-service-layer/",
      data: "The backbone: parcel polygons + APN + owner + mailing + assessed value from ~thousands of county FeatureServers",
      access: "arcgis",
      free: true,
      automatable: true,
      coverage: "Per-county (~3,000, each its own endpoint/schema)",
      caveat: "NOT statewide-uniform — some counties omit owner, some block paging, some have no GIS. Heavy per-county normalization; a scraping project, not one API.",
    },
    {
      name: "Government REO — HUD HomeStore / Fannie HomePath / Freddie HomeSteps",
      kind: "foreclosure",
      url: "https://www.hudhomestore.gov/",
      data: "Government foreclosure REO homes for sale (case #, address, list price, bid deadlines)",
      access: "gated",
      free: true,
      automatable: false,
      coverage: "National (small, volatile inventory)",
      caveat: "ToS-gated, human-only, no official public API. REO only (already-foreclosed), not pre-foreclosure/NOD lead data.",
    },
    {
      name: "County Recorder / Clerk foreclosure (NOD/NTS/lis pendens)",
      kind: "foreclosure",
      url: "https://www.dallascounty.org/departments/pubworks/property-division.php",
      data: "Notices of Default, Notices of Trustee Sale, lis pendens, sheriff/trustee sale lists",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county, wildly inconsistent",
      caveat: "Exactly the data NOT deduped or nationally aggregated for free — every county differs, many are PDF/legal-notice only.",
    },
    {
      name: "Probate court records (per-county / some state portals)",
      kind: "probate",
      url: "https://georgiaprobaterecords.com/",
      data: "Probate/estate filings: decedent, case number, petitioner, sometimes real property",
      access: "search",
      free: true,
      automatable: false,
      coverage: "Per-county, no national free source",
      caveat: "Human-only in nearly all jurisdictions; almost none expose an API/bulk export. Fresh probate + heir contact is the hardest free-data problem.",
    },
  ],
  paidOnly: [
    "Deduped NATIONAL foreclosure NOD/NTS/lis-pendens/auction feed — no free national source → PropertyRadar (~$59/mo), PropStream (~$99/mo), ATTOM/CoreLogic/BatchData",
    "Fresh NATIONAL probate filings + heir/petitioner contact — no free source → ProbateData (~$147/mo), CoreLogic",
    "Owner phone/email skip-trace — no free/legal bulk source → BatchData / PropStream / DealMachine (pay-per-lookup)",
    "Nationwide standardized PARCEL + OWNERSHIP as one API/bulk feed → Regrid ($25K-$65K/yr) or ReportAllUSA ($1.99/record); free tiers are view-only",
    "Institutional AVM / mortgage / lien nationwide → ATTOM / CoreLogic enterprise APIs",
    "Government REO as a clean API — no official API exists; only ToS-gated human browse",
  ],
};

/** The full registry, ordered for the /coverage directory. */
export const GOV_COVERAGE: StateCoverage[] = [
  CA,
  TX,
  FL,
  GA,
  NC,
  TN,
  SC,
  AZ,
  NV,
  CO,
  OH,
  IL,
  MI,
  PA,
  US,
];

/** Human labels for each access mode (used by the UI legend). */
export const ACCESS_LABELS: Record<GovAccess, string> = {
  api: "REST API",
  socrata: "Socrata API",
  arcgis: "ArcGIS REST",
  ckan: "CKAN API",
  csv: "Bulk file",
  search: "Search UI / PDF",
  gated: "ToS-gated",
};

/** Human labels for each record kind. */
export const KIND_LABELS: Record<GovSourceKind, string> = {
  assessor: "Assessor / parcel",
  tax_sale: "Tax sale",
  recorder: "Recorder / lien",
  probate: "Probate",
  foreclosure: "Foreclosure",
  portal: "Open-data portal",
  notes: "Notes",
};

/** Coverage record for a single state (case-insensitive USPS code or "US"). */
export function coverageForState(code: string): StateCoverage | undefined {
  const c = code.trim().toUpperCase();
  return GOV_COVERAGE.find((s) => s.code === c);
}

export interface GovCoverageSummary {
  /** Number of states (excluding the federal "US" cluster). */
  states: number;
  clusters: string[];
  totalSources: number;
  /** Sources that are free AND automatable (documented API or stable bulk file). */
  freeAutomatable: number;
  /** Sources that are free but human-only (search UI / PDF / ToS-gated). */
  freeHumanOnly: number;
  /** Distinct paid-only data types called out across all states. */
  paidOnlyTypes: number;
}

/** Roll-up used by the /coverage page header and any callers. */
export function govCoverageSummary(): GovCoverageSummary {
  const clusters = new Set<string>();
  let totalSources = 0;
  let freeAutomatable = 0;
  let freeHumanOnly = 0;
  let paidOnlyTypes = 0;
  let states = 0;
  for (const s of GOV_COVERAGE) {
    clusters.add(s.cluster);
    if (s.code !== "US") states += 1;
    paidOnlyTypes += s.paidOnly.length;
    for (const src of s.sources) {
      totalSources += 1;
      if (src.free && src.automatable) freeAutomatable += 1;
      else if (src.free) freeHumanOnly += 1;
    }
  }
  return {
    states,
    clusters: [...clusters],
    totalSources,
    freeAutomatable,
    freeHumanOnly,
    paidOnlyTypes,
  };
}
