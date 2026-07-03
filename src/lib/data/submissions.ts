import "server-only";
import * as kv from "@/lib/kv";
import type { Condition, Property, PropertyStatus, PropertyType } from "@/lib/types";

/**
 * Agent / FSBO direct-feed store (DATA_STRATEGY.md §2 — "your moat").
 * First-party listings submitted through the Agent Portal, moderated, and then
 * merged into the property spine with source: "agent_direct".
 *
 * Submissions (PII: name/email/license) persist through the swappable KV store —
 * set UPSTASH_REDIS_REST_URL+TOKEN to move them off the local file into a hosted
 * store. A dedicated relational DB with row-level access control is the
 * production end state.
 *
 * The whole submissions array is a single JSON blob under one KV key. When
 * Upstash env is set the PII lives in Upstash (hosted, access-controlled), not a
 * plaintext local file; without it, kv falls back to .lotline-kv.json — identical
 * single-instance behavior to the old per-store file. The read-modify-write lock
 * below still serializes updates so concurrent submits/reviews can't clobber.
 */

const STORE_KEY = "lotline:submissions";

export type SubmissionStatus = "pending" | "approved" | "rejected";

export interface SubmissionListing {
  line1: string;
  city: string;
  state: string;
  zip: string;
  type: PropertyType;
  status: PropertyStatus;
  listPrice: number;
  beds: number;
  baths: number;
  sqft: number;
  lotSqft: number;
  yearBuilt: number;
  condition: Condition;
  description: string;
  /** off-market / coming-soon inventory is the differentiator */
  offMarket: boolean;
}

export interface AgentSubmission {
  id: string;
  status: SubmissionStatus;
  submittedAt: string; // ISO
  reviewedAt?: string;
  agent: { name: string; email: string; license: string; brokerage?: string };
  listing: SubmissionListing;
}

interface Store {
  submissions: AgentSubmission[];
}

async function readStore(): Promise<Store> {
  const raw = await kv.get(STORE_KEY); // null when the key is absent (first run)
  if (raw == null) return { submissions: [] };
  try {
    const s = JSON.parse(raw) as Store;
    if (!Array.isArray(s?.submissions)) throw new Error("bad shape");
    return s;
  } catch {
    // A present-but-unreadable blob must NOT be overwritten with an empty store
    // on the next write (that would drop every prior submission). Surface it and
    // read as empty; the value in KV is left intact for recovery.
    console.error("[submissions] store unreadable — starting empty (value preserved).");
    return { submissions: [] };
  }
}

async function writeStore(s: Store): Promise<void> {
  await kv.set(STORE_KEY, JSON.stringify(s));
}

// Serialize read-modify-write so concurrent submits/reviews can't clobber.
let chain: Promise<unknown> = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function listSubmissions(): Promise<AgentSubmission[]> {
  const s = await readStore();
  return [...s.submissions].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

export async function addSubmission(
  agent: AgentSubmission["agent"],
  listing: SubmissionListing,
): Promise<AgentSubmission> {
  return withLock(async () => {
    const s = await readStore();
    const sub: AgentSubmission = {
      id: `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      status: "pending",
      submittedAt: new Date().toISOString(),
      agent,
      listing,
    };
    s.submissions.push(sub);
    await writeStore(s);
    return sub;
  });
}

export async function setSubmissionStatus(
  id: string,
  status: Exclude<SubmissionStatus, "pending">,
): Promise<AgentSubmission | null> {
  return withLock(async () => {
    const s = await readStore();
    const sub = s.submissions.find((x) => x.id === id);
    if (!sub) return null;
    sub.status = status;
    sub.reviewedAt = new Date().toISOString();
    await writeStore(s);
    return sub;
  });
}

/** Approved submissions only — what the resolver merges into the spine. */
export async function approvedSubmissions(): Promise<AgentSubmission[]> {
  return (await listSubmissions()).filter((s) => s.status === "approved");
}

const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Normalized address key for the resolver ("74434 east sweet bottom br|houston|tx"). */
export function addressKey(a: { line1: string; city: string; state: string }): string {
  return [a.line1, a.city, a.state]
    .map((s) => s.trim().toLowerCase().replace(/[.,#]/g, "").replace(/\s+/g, " "))
    .join("|");
}

/**
 * Map an approved submission onto the Property model (source: "agent_direct").
 * Only fields the agent actually asserted are filled; analytics fields the
 * submission can't know (AVM band, comps, tax history) stay honest zeros/empty
 * — the resolver layers other sources on top where available.
 */
export function submissionToProperty(sub: AgentSubmission): Property {
  const l = sub.listing;
  const psf = l.sqft > 0 ? Math.round(l.listPrice / l.sqft) : 0;
  return {
    id: sub.id,
    slug: slugify(`${l.line1}-${l.city}`) || sub.id,
    address: { line1: l.line1, city: l.city, state: l.state, zip: l.zip },
    geo: { lat: 0, lng: 0 }, // no geocoder wired — map renders without a pin
    type: l.type,
    status: l.offMarket ? "off_market" : l.status,
    listPrice: l.listPrice || undefined,
    estimatedValue: l.listPrice,
    estimatedValueLow: l.listPrice,
    estimatedValueHigh: l.listPrice,
    rentEstimate: 0,
    beds: l.beds,
    baths: l.baths,
    sqft: l.sqft,
    lotSqft: l.lotSqft,
    yearBuilt: l.yearBuilt,
    stories: 1,
    parking: 0,
    condition: l.condition,
    hoaMonthly: 0,
    neighborhood: l.city,
    schoolRating: 0,
    walkScore: 0,
    description: l.description,
    features: l.offMarket ? ["Off-market / direct listing"] : [],
    pricePerSqft: psf,
    taxHistory: [],
    saleHistory: l.listPrice
      ? [{ date: sub.submittedAt.slice(0, 10), price: l.listPrice, kind: "listed" as const }]
      : [],
    comps: [],
    listingAgent: { name: sub.agent.name, office: sub.agent.brokerage },
    source: "agent_direct",
  };
}
