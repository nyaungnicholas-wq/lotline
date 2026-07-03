import "server-only";

/**
 * Lightweight error-monitoring seam.
 *
 * captureError() ALWAYS logs to the server console, and — when SENTRY_DSN is
 * set — additionally POSTs a minimal event to Sentry's store endpoint on a
 * best-effort basis. It swallows every failure: capturing an error must never
 * itself throw or block the request path.
 *
 * ── Env-gated + honest ──
 *   No SENTRY_DSN (the default) → console-only. `isMonitoringConfigured()`
 *   returns false so callers/health checks can report the honest state.
 *   Set SENTRY_DSN to also forward events to Sentry.
 *
 * This is deliberately a tiny seam, not a full SDK: it speaks just enough of
 * the Sentry Store API to send an event with no dependencies. The production
 * path is `npm i @sentry/nextjs` and its instrumentation hooks (breadcrumbs,
 * tracing, source maps, release health) — swap the body here for
 * `Sentry.captureException(err)` at that point and every call site is unchanged.
 */

export interface ErrorContext {
  /** Where the error happened, e.g. "concierge.route" or "propertyradar.get". */
  where?: string;
  /** Any small, non-sensitive extra data to attach to the event. */
  extra?: Record<string, unknown>;
}

/** True when SENTRY_DSN is configured — this seam is env-gated. */
export function isMonitoringConfigured(): boolean {
  return Boolean(process.env.SENTRY_DSN?.trim());
}

/**
 * Note: this integration is env-gated. Without SENTRY_DSN, captureError is a
 * console-only logger; with it, events are additionally forwarded to Sentry.
 */
export const MONITORING_NOTE =
  "Env-gated error seam: console-only unless SENTRY_DSN is set. A full @sentry/nextjs install is the production path.";

/** Parse a Sentry DSN into the store endpoint + auth key. Null when malformed. */
function parseDsn(dsn: string): { storeUrl: string; publicKey: string } | null {
  try {
    // DSN form: https://<publicKey>@<host>/<projectId>
    const u = new URL(dsn);
    const publicKey = u.username;
    const projectId = u.pathname.replace(/^\/+/, "");
    if (!publicKey || !projectId) return null;
    const storeUrl = `${u.protocol}//${u.host}/api/${projectId}/store/`;
    return { storeUrl, publicKey };
  } catch {
    return null;
  }
}

function errorToPayload(err: unknown, context?: ErrorContext): Record<string, unknown> {
  const e = err instanceof Error ? err : new Error(String(err));
  return {
    event_id: (globalThis.crypto?.randomUUID?.() ?? String(Date.now())).replace(/-/g, ""),
    timestamp: new Date().toISOString(),
    platform: "node",
    level: "error",
    logger: "lotline",
    ...(context?.where ? { transaction: context.where } : {}),
    ...(context?.extra ? { extra: context.extra } : {}),
    exception: {
      values: [{ type: e.name, value: e.message }],
    },
  };
}

export function captureError(err: unknown, context?: ErrorContext): void {
  // 1) Always log locally — the honest baseline that works with zero config.
  const label = context?.where ? `[monitoring:${context.where}]` : "[monitoring]";
  console.error(label, err, context?.extra ?? "");

  // 2) Best-effort forward to Sentry when configured. Fire-and-forget; any
  //    failure (bad DSN, network, non-2xx) is swallowed so capture never throws.
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return;
  const parsed = parseDsn(dsn);
  if (!parsed) {
    console.error("[monitoring] SENTRY_DSN is malformed — event not forwarded.");
    return;
  }

  void (async () => {
    try {
      await fetch(parsed.storeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Sentry-Auth": [
            "Sentry sentry_version=7",
            "sentry_client=lotline-seam/0.1",
            `sentry_key=${parsed.publicKey}`,
          ].join(", "),
        },
        body: JSON.stringify(errorToPayload(err, context)),
        cache: "no-store",
      });
    } catch {
      // Swallow — capturing an error must never itself raise.
    }
  })();
}
