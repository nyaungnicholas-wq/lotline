import "server-only";

/**
 * Notification seam for Sentinel deal-watch alerts (email/SMS).
 *
 * Sentinel currently tracks "what have I seen" per metro in the browser
 * (src/lib/workspace.ts). Server-side alerting — "email me when a new listing
 * matches my saved search" — flows through THIS one function so pages and jobs
 * never talk to an ESP directly. Swap providers here without touching callers.
 *
 * ── Env-gated + honest ──
 * Email is delivered via Resend when RESEND_API_KEY is set. Without the key
 * (the default), nothing is sent and the call returns { sent:false,
 * via:"unconfigured" } — an honest no-op the caller can surface as "email
 * alerts not configured" rather than pretending a message went out.
 *
 *   Set RESEND_API_KEY to enable Sentinel email alerts.
 *   Optionally set NOTIFY_FROM (defaults to "Lotline <alerts@lotline.app>").
 *
 * SMS lives alongside email in `sendSms` below (Twilio branch, env-gated behind
 * TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM). It is a seam only — not
 * yet wired into any route or UI.
 *
 * Both functions NEVER throw — a delivery failure resolves to
 * { sent:false, via:"error" } so an alert hiccup can't crash a request.
 */

export interface NotificationInput {
  /** Recipient — an email address today; a phone number once the Twilio branch is added. */
  to: string;
  subject: string;
  body: string;
}

export interface NotificationResult {
  sent: boolean;
  /** "resend" on success, "unconfigured" when no key, "error" on a swallowed failure. */
  via: string;
}

const DEFAULT_FROM = "Lotline <alerts@lotline.app>";

function resendApiKey(): string | undefined {
  return process.env.RESEND_API_KEY?.trim() || undefined;
}

export async function sendNotification(
  input: NotificationInput,
): Promise<NotificationResult> {
  const key = resendApiKey();

  // Env-gated: no key → honest no-op, so the UI can show an accurate hint.
  if (!key) return { sent: false, via: "unconfigured" };

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.NOTIFY_FROM?.trim() || DEFAULT_FROM,
        to: [input.to],
        subject: input.subject,
        // Resend accepts `text` (or `html`); plain text is honest and safe.
        text: input.body,
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error(`[notify] Resend responded HTTP ${res.status}`);
      return { sent: false, via: "error" };
    }
    return { sent: true, via: "resend" };
  } catch (err) {
    // Never throw from the alert path — a send failure must not break the request.
    console.error("[notify] send failed:", err);
    return { sent: false, via: "error" };
  }
}

/* ── SMS (Twilio branch) ──
 * Env-gated behind three vars — ALL must be set to enable SMS:
 *   TWILIO_ACCOUNT_SID  — your Twilio Account SID (starts "AC…").
 *   TWILIO_AUTH_TOKEN   — the matching auth token (the Basic-auth password).
 *   TWILIO_FROM         — the sending phone number in E.164, e.g. "+15551234567".
 * Without all three, sendSms is an honest no-op → { sent:false, via:"unconfigured" }.
 *
 * This is a SEAM only: it is not wired into any route or UI yet. Like
 * sendNotification it NEVER throws — a delivery failure resolves to
 * { sent:false, via:"error" }. */

export interface SmsInput {
  /** Recipient phone number in E.164 format, e.g. "+15551234567". */
  to: string;
  /** Message text. */
  body: string;
}

export interface SmsResult {
  sent: boolean;
  /** "twilio" on success, "unconfigured" when env is missing, "error" on a swallowed failure. */
  via: string;
}

function twilioEnv(): { sid: string; token: string; from: string } | null {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM?.trim();
  if (sid && token && from) return { sid, token, from };
  return null;
}

export async function sendSms(input: SmsInput): Promise<SmsResult> {
  const env = twilioEnv();

  // Env-gated: any missing var → honest no-op so the caller can show an accurate hint.
  if (!env) return { sent: false, via: "unconfigured" };

  try {
    // Twilio Messages API: POST form-encoded To/From/Body with HTTP Basic auth
    // (SID as username, auth token as password).
    const auth = Buffer.from(`${env.sid}:${env.token}`).toString("base64");
    const form = new URLSearchParams({ To: input.to, From: env.from, Body: input.body });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(env.sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        cache: "no-store",
      },
    );
    if (!res.ok) {
      console.error(`[notify] Twilio responded HTTP ${res.status}`);
      return { sent: false, via: "error" };
    }
    return { sent: true, via: "twilio" };
  } catch (err) {
    // Never throw from the alert path — a send failure must not break the request.
    console.error("[notify] sendSms failed:", err);
    return { sent: false, via: "error" };
  }
}
