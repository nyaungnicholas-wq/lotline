/**
 * Agent brand shown on client-facing reports (share links, CMA). Pure helpers
 * with NO "use client" and no browser-only APIs, so both the client workspace
 * hooks and the server-rendered /share page can use them.
 */

export interface BrandProfile {
  name?: string;
  brokerage?: string;
  phone?: string;
  tagline?: string;
}

const cap = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n).trim() : "");

export function coerceBrand(raw: unknown): BrandProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const b: BrandProfile = {};
  if (cap(r.name, 60)) b.name = cap(r.name, 60);
  if (cap(r.brokerage, 80)) b.brokerage = cap(r.brokerage, 80);
  if (cap(r.phone, 30)) b.phone = cap(r.phone, 30);
  if (cap(r.tagline, 120)) b.tagline = cap(r.tagline, 120);
  return Object.keys(b).length > 0 ? b : null;
}

/** URL-safe encoding so the brand travels with a share link (client-side). */
export function encodeBrand(brand: BrandProfile | null): string {
  // Coerce first: an empty/all-blank profile normalizes to null → "" (nothing
  // to carry on the link), and a real one is validated + capped before encoding.
  const coerced = coerceBrand(brand);
  if (!coerced) return "";
  try {
    const json = JSON.stringify(coerced);
    const b64 =
      typeof btoa === "function"
        ? btoa(unescape(encodeURIComponent(json)))
        : Buffer.from(json, "utf8").toString("base64");
    return encodeURIComponent(b64);
  } catch {
    return "";
  }
}

/** Decode a brand token — server-safe (Buffer when atob is absent). */
export function decodeBrand(token: string | undefined | null): BrandProfile | null {
  if (!token) return null;
  try {
    const b64 = decodeURIComponent(token);
    const json =
      typeof atob === "function"
        ? decodeURIComponent(escape(atob(b64)))
        : Buffer.from(b64, "base64").toString("utf8");
    return coerceBrand(JSON.parse(json));
  } catch {
    return null;
  }
}
