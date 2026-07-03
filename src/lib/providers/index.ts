import type { PropertyProvider } from "./types";
import { MockProvider } from "./mock";
import { AttomProvider, PropertyRadarProvider } from "./stubs";
import { HybridProvider } from "./hybrid";
import { SimplyRetsProvider } from "./simplyrets";
import { ResolverProvider } from "./resolver";
import { killSwitchOn } from "../killswitch";

export type { PropertyProvider, SearchFilters } from "./types";

/**
 * Select the active data provider from the environment.
 *
 *   DATA_PROVIDER=demo|mls|propertyradar|attom|rentcast   (default: demo)
 *
 * Special cases:
 *   - RENTCAST_API_KEY present (DATA_PROVIDER demo or rentcast) → the HYBRID
 *     provider: demo dataset for free browsing, real address lookups via
 *     RentCast (cap-guarded).
 *   - "mls" is implemented against SimplyRETS — the free demo credentials are
 *     built in, real feed credentials swap in via env (DATA_STRATEGY.md §1).
 *   - PropertyRadar/ATTOM full-provider modes remain stubs that throw clearly;
 *     ATTOM already serves public-records ENRICHMENT through the resolver.
 *
 * Whatever the base, it's wrapped in the RESOLVER (DATA_STRATEGY.md §6): the
 * merge layer that composes MLS listings, public records, and agent-direct
 * submissions around the base records with per-field provenance — behind this
 * one seam, so no page rewrites.
 */
let cached: PropertyProvider | null = null;

export function getProvider(): PropertyProvider {
  if (cached) return cached;
  // Emergency brake: force the synthetic demo dataset, no paid data calls.
  if (killSwitchOn()) {
    cached = new ResolverProvider(new MockProvider());
    return cached;
  }
  const choice = (process.env.DATA_PROVIDER ?? "demo").toLowerCase();
  let base: PropertyProvider;
  switch (choice) {
    case "mls":
      base = new SimplyRetsProvider();
      break;
    case "propertyradar":
      base = new PropertyRadarProvider();
      break;
    case "attom":
      base = new AttomProvider();
      break;
    case "rentcast":
    case "demo":
    default:
      base = process.env.RENTCAST_API_KEY ? new HybridProvider() : new MockProvider();
      break;
  }
  cached = new ResolverProvider(base);
  return cached;
}

/** True when the app is serving the synthetic demo dataset. */
export function isDemoMode(): boolean {
  return !getProvider().isLive;
}
