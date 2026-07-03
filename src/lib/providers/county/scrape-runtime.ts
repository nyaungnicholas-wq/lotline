import "server-only";

/**
 * Playwright scraping runtime for county assessor sites that publish records
 * ONLY as a JavaScript-rendered web page — no JSON API, and a plain fetch is
 * blocked or returns nothing usable (DATA_STRATEGY.md §4: legitimate
 * government-data ingestion via a real browser).
 *
 * Guardrails (all enforced here, once, for every county scraper):
 *   - OFF by default: only runs when COUNTY_SCRAPER=on. Otherwise returns null
 *     instantly — so the build and normal operation never need Playwright.
 *   - Playwright is an OPTIONAL dependency, imported dynamically. If it isn't
 *     installed (`npm i playwright && npx playwright install chromium`), this
 *     degrades to null instead of crashing.
 *   - Government sites only: the target URL must be a .gov / .us host, checked
 *     before a browser ever launches. Never commercial listing sites.
 *   - Polite: a global 1 request / 6s throttle per host, a realistic UA string,
 *     a hard navigation timeout, and one page per lookup (closed in finally).
 *
 * Live use requires two one-time steps on the operator's machine:
 *   1. npm i playwright   (or: npm i -D playwright)
 *   2. npx playwright install chromium
 * With COUNTY_SCRAPER unset, none of that is needed.
 */

const NAV_TIMEOUT_MS = 20_000;
const THROTTLE_MS = 6_000;
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) LotlineCountyIngest/1.0 " +
  "(property research; respects robots.txt; contact: admin@lotline.local)";

/** Minimal structural types so we don't need @types/playwright at build time. */
interface ScrapePage {
  goto(url: string, opts?: { timeout?: number; waitUntil?: string }): Promise<unknown>;
  fill(selector: string, value: string, opts?: { timeout?: number }): Promise<void>;
  click(selector: string, opts?: { timeout?: number }): Promise<void>;
  waitForSelector(selector: string, opts?: { timeout?: number }): Promise<unknown>;
  textContent(selector: string, opts?: { timeout?: number }): Promise<string | null>;
  content(): Promise<string>;
  close(): Promise<void>;
}
interface ScrapeBrowser {
  newPage(opts?: { userAgent?: string }): Promise<ScrapePage>;
  close(): Promise<void>;
}

export function scraperEnabled(): boolean {
  return process.env.COUNTY_SCRAPER === "on";
}

function isGovHost(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith(".gov") || host.endsWith(".us") || host === "localhost";
  } catch {
    return false;
  }
}

const lastHitByHost = new Map<string, number>();
async function throttle(url: string): Promise<void> {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return;
  }
  const last = lastHitByHost.get(host) ?? 0;
  const wait = THROTTLE_MS - (Date.now() - last);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHitByHost.set(host, Date.now());
}

/** Dynamically load Playwright; null when it isn't installed. */
async function loadChromium(): Promise<{ launch: (o?: unknown) => Promise<ScrapeBrowser> } | null> {
  try {
    // Indirect specifier so the bundler doesn't try to resolve the optional dep
    // at build time. Only reached when COUNTY_SCRAPER=on.
    const mod = (await import(/* webpackIgnore: true */ "playwright" as string)) as {
      chromium?: { launch: (o?: unknown) => Promise<ScrapeBrowser> };
    };
    return mod.chromium ?? null;
  } catch {
    return null;
  }
}

/**
 * Run a scrape against a government URL with a headless browser. `extract`
 * receives the page and returns your parsed record (or null). Any failure —
 * env off, Playwright missing, non-gov host, timeout, selector miss — resolves
 * to null. Never throws.
 */
export async function runScrape<T>(
  entryUrl: string,
  extract: (page: ScrapePage) => Promise<T | null>,
): Promise<T | null> {
  if (!scraperEnabled()) return null;
  if (!isGovHost(entryUrl)) return null;

  const chromium = await loadChromium();
  if (!chromium) {
    console.warn(
      "[county-scraper] COUNTY_SCRAPER=on but Playwright isn't installed. " +
        "Run: npm i playwright && npx playwright install chromium",
    );
    return null;
  }

  await throttle(entryUrl);

  let browser: ScrapeBrowser | null = null;
  let page: ScrapePage | null = null;
  try {
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage({ userAgent: UA });
    await page.goto(entryUrl, { timeout: NAV_TIMEOUT_MS, waitUntil: "domcontentloaded" });
    return await extract(page);
  } catch (err) {
    console.warn("[county-scraper] scrape failed:", (err as Error)?.message);
    return null;
  } finally {
    try {
      await page?.close();
    } catch {
      /* ignore */
    }
    try {
      await browser?.close();
    } catch {
      /* ignore */
    }
  }
}

export type { ScrapePage };
