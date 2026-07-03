import { NextResponse } from "next/server";
import { addSubmission, type SubmissionListing } from "@/lib/data/submissions";
import type { Condition, PropertyStatus, PropertyType } from "@/lib/types";

/**
 * POST /api/portal/submit — Agent/FSBO direct listing submission
 * (DATA_STRATEGY.md §2). Writes a PENDING submission; nothing surfaces in the
 * app until it's approved in /portal/review.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 8;
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX_REQ_PER_WINDOW;
}

const TYPES: PropertyType[] = ["single_family", "condo", "townhouse", "multi_family", "land"];
const STATUSES: PropertyStatus[] = ["for_sale", "pending", "off_market"];
const CONDITIONS: Condition[] = ["pristine", "updated", "average", "dated", "distressed"];

const str = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, max)
    .trim();
const num = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0;
};

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const agent = {
    name: str(body.agentName, 80),
    email: str(body.agentEmail, 120),
    license: str(body.agentLicense, 40),
    brokerage: str(body.agentBrokerage, 80) || undefined,
  };
  const listing: SubmissionListing = {
    line1: str(body.line1, 120),
    city: str(body.city, 60),
    state: str(body.state, 2).toUpperCase(),
    zip: str(body.zip, 10),
    type: TYPES.includes(body.type as PropertyType) ? (body.type as PropertyType) : "single_family",
    status: STATUSES.includes(body.status as PropertyStatus)
      ? (body.status as PropertyStatus)
      : "for_sale",
    listPrice: num(body.listPrice, 0, 500_000_000),
    beds: num(body.beds, 0, 50),
    baths: num(body.baths, 0, 50),
    sqft: num(body.sqft, 0, 100_000),
    lotSqft: num(body.lotSqft, 0, 50_000_000),
    yearBuilt: num(body.yearBuilt, 0, new Date().getFullYear() + 2),
    condition: CONDITIONS.includes(body.condition as Condition)
      ? (body.condition as Condition)
      : "average",
    description: str(body.description, 1200),
    offMarket: Boolean(body.offMarket),
  };

  const missing: string[] = [];
  if (!agent.name) missing.push("agentName");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(agent.email)) missing.push("agentEmail");
  if (!agent.license) missing.push("agentLicense");
  if (!listing.line1) missing.push("line1");
  if (!listing.city) missing.push("city");
  if (listing.state.length !== 2) missing.push("state");
  if (listing.listPrice <= 0) missing.push("listPrice");
  if (missing.length > 0) {
    return NextResponse.json({ error: "invalid", fields: missing }, { status: 400 });
  }

  const sub = await addSubmission(agent, listing);
  return NextResponse.json({ ok: true, id: sub.id, status: sub.status });
}
