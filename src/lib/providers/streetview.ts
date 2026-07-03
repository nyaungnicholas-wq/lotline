import "server-only";
import * as kv from "@/lib/kv";
import { killSwitchOn } from "@/lib/killswitch";

/**
 * Google Street View Static — a REAL exterior photo of the actual address, for
 * listings that carry no MLS photos (RentCast's feed, incl. California). The key
 * never reaches the client (images are proxied through /api/streetview).
 *
 * COST CONTROL (Street View Static is billed per image):
 *  1. FREE metadata pre-check — addresses with no imagery never trigger a billed
 *     image call; the ok/none result is cached in kv.
 *  2. Hard monthly cap (STREETVIEW_MONTHLY_CAP) via the same swappable kv store
 *     as the RentCast/NVIDIA guards — atomic reserve-then-check, fail-safe CLOSED
 *     (a kv error counts as "at cap", so an outage never spends).
 *  3. The proxy sets a 7-day immutable cache header, so repeat views don't rebill.
 *  4. The kill switch (LOTLINE_KILL_SWITCH=on) disables it entirely.
 */

const CAP = Math.max(0, Number(process.env.STREETVIEW_MONTHLY_CAP ?? "1000"));

function apiKey(): string {
  return process.env.GOOGLE_STREETVIEW_API_KEY || process.env.GOOGLE_PLACES_API_KEY || "";
}

/** True when Street View can run (a key is set and the kill switch is off). */
export function hasStreetView(): boolean {
  return !killSwitchOn() && apiKey().length > 0;
}

function monthKey(): string {
  return `sv:usage:${new Date().toISOString().slice(0, 7)}`; // sv:usage:YYYY-MM
}

function metaKey(address: string): string {
  return `sv:meta:${address.toLowerCase().replace(/\s+/g, " ").slice(0, 120)}`;
}

/** FREE metadata check (cached): does Street View have imagery for this address? */
async function hasImagery(address: string): Promise<boolean> {
  const key = metaKey(address);
  try {
    const cached = await kv.get(key);
    if (cached === "ok") return true;
    if (cached === "none") return false;
  } catch {
    /* fall through to a live check */
  }
  try {
    const url =
      `https://maps.googleapis.com/maps/api/streetview/metadata` +
      `?location=${encodeURIComponent(address)}&key=${apiKey()}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const json = (await res.json().catch(() => ({}))) as { status?: string };
    const ok = json.status === "OK";
    await kv.set(key, ok ? "ok" : "none").catch(() => undefined);
    return ok;
  } catch {
    return false;
  }
}

/** Reserve a billed slot; false when at cap or on a kv error (fail-safe closed). */
async function reserve(): Promise<boolean> {
  try {
    const n = await kv.incrBy(monthKey(), 1);
    if (n > CAP) {
      await kv.incrBy(monthKey(), -1).catch(() => undefined);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetch a Street View JPEG for an address. Returns null when there's no key, no
 * imagery, the cap is hit, or on any error — the caller then shows the art cover.
 */
export async function streetViewImage(
  address: string,
  size = "640x400",
): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  if (!hasStreetView() || !address.trim()) return null;
  if (!(await hasImagery(address))) return null;
  if (!(await reserve())) return null;
  try {
    const url =
      `https://maps.googleapis.com/maps/api/streetview` +
      `?size=${size}&location=${encodeURIComponent(address)}&fov=80&return_error_code=true&key=${apiKey()}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      await kv.incrBy(monthKey(), -1).catch(() => undefined);
      return null;
    }
    return {
      body: await res.arrayBuffer(),
      contentType: res.headers.get("content-type") || "image/jpeg",
    };
  } catch {
    await kv.incrBy(monthKey(), -1).catch(() => undefined);
    return null;
  }
}

/** Current month's Street View usage vs the cap (for honest UI / audits). */
export async function getStreetViewUsage(): Promise<{ used: number; cap: number }> {
  try {
    const raw = await kv.get(monthKey());
    return { used: Math.max(0, Number(raw ?? 0)), cap: CAP };
  } catch {
    return { used: 0, cap: CAP };
  }
}
