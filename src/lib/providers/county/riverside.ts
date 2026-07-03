import "server-only";
import type { CountyRecord } from "./types";
import { runScrape, scraperEnabled, type ScrapePage } from "./scrape-runtime";

/**
 * Riverside County (CA) assessor adapter — a BROWSER-SCRAPING TEMPLATE
 * (DATA_STRATEGY.md §4), and an honest illustration of why scraping is the
 * fallback of last resort:
 *
 *   - Riverside publishes NO usable open API. Its ArcGIS parcel service returns
 *     500 / "Failure to access the DBMS server" to anonymous callers, and the
 *     assessor site (asrclkrec.com) is a JavaScript app with no documented
 *     search endpoint. (Verified 2026-07.)
 *   - So this county can only be reached by driving a real browser — which is
 *     exactly what Playwright is for, BUT the target site's search URL and DOM
 *     selectors must be captured from the live site first. They are NOT known
 *     here, so this adapter ships DISABLED and returns null until an operator
 *     supplies verified values via env. It never guesses and never fabricates.
 *
 * Contrast: LA County and San Francisco expose official JSON endpoints, so
 * those adapters (la.ts, sf.ts) work with no browser at all and are the
 * recommended path. Reach for this scraper only for a county you actually need
 * that has no API — and tune it against that county's live site first.
 *
 * To activate (operator, one time):
 *   1. npm i playwright && npx playwright install chromium
 *   2. Load the county's real parcel search in a browser, find the search URL,
 *      the address input selector, the submit control, and the result-field
 *      selectors.
 *   3. Set:  COUNTY_SCRAPER=on
 *            RIVERSIDE_SEARCH_URL=<the real .gov/.us search page>
 *            RIVERSIDE_SEL_ADDRESS / RIVERSIDE_SEL_SUBMIT / RIVERSIDE_SEL_RESULT
 *            RIVERSIDE_SEL_APN / RIVERSIDE_SEL_LAND / RIVERSIDE_SEL_IMP
 */

// Riverside County incorporated cities (used only to route an address here).
const RIVERSIDE_CITIES = new Set([
  "riverside", "moreno valley", "corona", "temecula", "murrieta", "menifee",
  "hemet", "perris", "indio", "palm springs", "palm desert", "cathedral city",
  "lake elsinore", "eastvale", "jurupa valley", "beaumont", "san jacinto",
  "coachella", "la quinta", "wildomar", "norco", "banning", "desert hot springs",
  "rancho mirage", "canyon lake", "blythe", "calimesa", "indian wells",
]);

export function isRiversideCity(city: string): boolean {
  return RIVERSIDE_CITIES.has(city.trim().toLowerCase());
}

/** Operator-supplied, verified-against-the-live-site config. All required. */
interface ScrapeConfig {
  url: string;
  selAddress: string;
  selSubmit: string;
  selResult: string;
  selApn: string;
  selLand?: string;
  selImp?: string;
}

function loadConfig(): ScrapeConfig | null {
  const url = process.env.RIVERSIDE_SEARCH_URL;
  const selAddress = process.env.RIVERSIDE_SEL_ADDRESS;
  const selSubmit = process.env.RIVERSIDE_SEL_SUBMIT;
  const selResult = process.env.RIVERSIDE_SEL_RESULT;
  const selApn = process.env.RIVERSIDE_SEL_APN;
  // Without a real URL + the core selectors this stays disabled — no guessing.
  if (!url || !selAddress || !selSubmit || !selResult || !selApn) return null;
  return {
    url,
    selAddress,
    selSubmit,
    selResult,
    selApn,
    selLand: process.env.RIVERSIDE_SEL_LAND,
    selImp: process.env.RIVERSIDE_SEL_IMP,
  };
}

function num(text: string | null | undefined): number | undefined {
  if (!text) return undefined;
  const n = Number(text.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

async function readField(page: ScrapePage, selector?: string): Promise<string | undefined> {
  if (!selector) return undefined;
  try {
    const t = await page.textContent(selector, { timeout: 3_000 });
    return t?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Look up a Riverside County parcel by street address via a headless browser.
 * Returns null when scraping is disabled, unconfigured, Playwright is absent,
 * or the search yields nothing — never throws, never fabricates.
 */
export async function lookupRiverside(address: {
  line1: string;
  city: string;
  state: string;
}): Promise<CountyRecord | null> {
  if (!scraperEnabled()) return null;
  if (address.state.trim().toUpperCase() !== "CA" || !isRiversideCity(address.city)) return null;

  const cfg = loadConfig();
  if (!cfg) {
    console.warn(
      "[county:riverside] scraper on but not configured. Riverside has no open API, so " +
        "set RIVERSIDE_SEARCH_URL + RIVERSIDE_SEL_* (captured from the live site) to enable. " +
        "Until then, Riverside addresses return no county record (never fabricated).",
    );
    return null;
  }

  return runScrape<CountyRecord>(cfg.url, async (page) => {
    await page.fill(cfg.selAddress, address.line1, { timeout: 8_000 });
    await page.click(cfg.selSubmit, { timeout: 8_000 });
    await page.waitForSelector(cfg.selResult, { timeout: 10_000 });

    const apn = await readField(page, cfg.selApn);
    if (!apn) return null; // no parcel matched — safe miss

    return {
      county: "Riverside",
      apn,
      assessedLand: num(await readField(page, cfg.selLand)),
      assessedImprovements: num(await readField(page, cfg.selImp)),
      sourceLabel: "Riverside County Assessor (official, scraped)",
      sourceUrl: cfg.url,
    };
  });
}
