import { NextResponse } from "next/server";
import { sendNotification } from "@/lib/notify";

/**
 * POST /api/sentinel/notify — "email me these new listings" from the Sentinel
 * briefing. Body: { email: string, summary: string }.
 *
 * The whole email path is env-gated behind RESEND_API_KEY (see src/lib/notify.ts).
 * Without the key this route stays honest: it validates the request, then reports
 * { ok:false, reason:"email_not_configured" } instead of pretending a message
 * went out. With the key set it POSTs to Resend via sendNotification.
 *
 * Input is never trusted: the email is regex-validated, the summary is
 * control-char-stripped and length-capped, and the route is per-IP rate limited
 * (the global proxy.ts backstop covers it too — /api/sentinel/notify is in the
 * matcher). This handler NEVER throws — every branch resolves to a JSON body.
 */

const WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 10; // outbound email is the expensive/abusable side
const hits = new Map<string, number[]>();

function isRateLimited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return recent.length > MAX_REQ_PER_WINDOW;
}

// Strip control chars, cap length, trim. Same sanitize posture as other routes.
const clean = (s: unknown, max: number) =>
  String(s ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, max)
    .trim();

// Pragmatic single-line email check — good enough to reject junk without
// pretending to be an RFC validator. The real gate is Resend accepting it.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL = 254; // RFC 5321 address length ceiling
const MAX_SUMMARY = 2000;

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "local";
  if (isRateLimited(ip, Date.now())) {
    return NextResponse.json({ ok: false, reason: "rate_limited" }, { status: 429 });
  }

  let body: { email?: unknown; summary?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, reason: "bad_request" }, { status: 400 });
  }

  const email = clean(body.email, MAX_EMAIL).toLowerCase();
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { ok: false, reason: "invalid_email", note: "Enter a valid email address." },
      { status: 400 },
    );
  }

  const summary = clean(body.summary, MAX_SUMMARY);
  if (!summary) {
    return NextResponse.json(
      { ok: false, reason: "empty_summary", note: "Nothing to send — no new listings in the summary." },
      { status: 400 },
    );
  }

  // sendNotification never throws (returns via:"unconfigured" | "error" | "resend");
  // the try/catch is defensive so this handler can't crash even if that changes.
  let result: { sent: boolean; via: string };
  try {
    result = await sendNotification({
      to: email,
      subject: "Your Lotline Sentinel briefing — new listings",
      body: summary,
    });
  } catch (e) {
    console.error("[sentinel/notify]", e);
    return NextResponse.json(
      { ok: false, reason: "send_failed", note: "Couldn't send the email — try again." },
      { status: 502 },
    );
  }

  // Env-gated + honest: no RESEND_API_KEY → tell the caller plainly, don't fake a send.
  if (result.via === "unconfigured") {
    return NextResponse.json(
      {
        ok: false,
        reason: "email_not_configured",
        note: "Email alerts aren't set up yet — add RESEND_API_KEY to enable Sentinel email.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!result.sent) {
    return NextResponse.json(
      { ok: false, reason: "send_failed", note: "Couldn't send the email — try again." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    { ok: true, via: result.via },
    { headers: { "Cache-Control": "no-store" } },
  );
}
