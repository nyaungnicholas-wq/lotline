# Deploying Lotline to Vercel

Next.js 16 (App Router, Turbopack). Vercel auto-detects the framework; `vercel.json`
raises the API function timeout to 60s so the AI/vision routes don't 504, and
registers the daily gov-record refresh cron (`/api/cron/gov-refresh`, 08:00 UTC).

## ⛔ Prerequisite (do this FIRST — the deploy is unsafe without it)

**Upstash Redis is REQUIRED on Vercel, not optional.** Every spend cap
(RentCast, NVIDIA, Street View) counts calls in the `kv` store. Locally that
falls back to a JSON file — but **Vercel's serverless filesystem is read-only**,
so the file fallback can't persist and would reset on every cold start, making
the caps decorative. One viral moment could then drain your API budget.

1. Create a free database at <https://console.upstash.com> → open it → **REST API**.
2. Copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
3. Add both in Vercel (step 2 below). That single change makes all three caps
   survive cold starts.

## 1. Import the repo

- Vercel → **Add New… → Project → Import** `nyaungnicholas-wq/lotline`.
- Framework preset: **Next.js** (auto). Build/output settings: leave default.

## 2. Environment variables (Vercel → Settings → Environment Variables)

**Required for a safe launch**
| Var | Value |
|---|---|
| `UPSTASH_REDIS_REST_URL` | from Upstash |
| `UPSTASH_REDIS_REST_TOKEN` | from Upstash |
| `AUTH_SECRET` | `openssl rand -base64 32` (needed by next-auth) |
| `CRON_SECRET` | `openssl rand -hex 32` — auths the daily `/api/cron/gov-refresh` job. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` automatically once this env var exists; without it the cron route fails closed (401) and gov records simply never auto-refresh. |

**County gov-record lookups need NO keys.** All four wired counties — Cook IL
(Socrata), LA CA (Assessor portal API), Maricopa AZ (Assessor GIS ArcGIS),
Miami-Dade FL (Property Appraiser ArcGIS) — are keyless. `SOCRATA_APP_TOKEN` is
optional (raises the Cook throttle). There is deliberately no
`MARICOPA_ASSESSOR_TOKEN`: the county's official JSON API needs an emailed
token, so Lotline uses the keyless ArcGIS layer instead. The cron's watch list
lives in the same kv store — one more reason **Upstash is required**: on
Vercel's read-only filesystem, both the spend caps AND the gov watch
list/refresh bookkeeping need Redis to persist.

**Already working locally — copy from `.env.local` if you want them live**
| Var | Purpose |
|---|---|
| `RENTCAST_API_KEY` | real for-sale listings (`/listings`) |
| `NVIDIA_API_KEY` + `LLM_MODEL` + `LLM_VISION_MODEL` | AI concierge + Inspector vision |
| `GOOGLE_PLACES_API_KEY` | address autocomplete **and** Street View photos (enable "Street View Static API" + "Places API (New)" on the key) |
| `ATTOM_API_KEY`, `REPLIERS_API_KEY` | public records / sandbox MLS |

**Caps & brakes (optional — sensible defaults exist)**
`RENTCAST_MONTHLY_CAP` (47) · `CLAUDE_MONTHLY_CAP` (300) · `STREETVIEW_MONTHLY_CAP` (1000) · `LOTLINE_KILL_SWITCH` (leave blank; set `on` to instantly force demo mode, no paid calls) · `LIVE_LISTINGS_NEW_METROS_PER_DAY` (3 — per-day budget of brand-new metros RentCast may fetch) · `RATE_LIMIT_PER_IP` (45 req/min) · `RATE_LIMIT_GLOBAL` (200 req/min).

**Auth, LLM overrides, notifications & monitoring (optional — each feature stays off without its vars)**
| Var | Purpose |
|---|---|
| `AUTH_GOOGLE_ID` + `AUTH_GOOGLE_SECRET` | Google OAuth sign-in (next-auth); also set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` to show the button on `/signin` |
| `OPENAI_API_KEY` **or** `LLM_API_KEY` + `LLM_BASE_URL` | run the AI brain on OpenAI or any OpenAI-compatible endpoint instead of NVIDIA/Anthropic (`src/lib/ai/claude-guard.ts`) |
| `LLM_MAX_IMAGES` | max photos per Inspector vision call (default 1 → 2×2 montage) |
| `RESEND_API_KEY` + `NOTIFY_FROM` | Sentinel email alerts (`src/lib/notify.ts`) |
| `TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM` | Sentinel SMS alerts (seam only) |
| `SENTRY_DSN` | error monitoring (console-only without it) |

> Set every var for **Production** (and Preview if you want preview deploys live).
> Most vars are annotated in `.env.example`; the auth, notification, monitoring, and
> rate-limit vars are documented only in the tables above.

## 3. Deploy

Push to `main` (or click **Deploy**). CLI alternative:

```bash
npm i -g vercel
vercel --prod
```

## 4. Post-deploy verification (do all five)

1. **Caps survive a cold start** — the whole point of Upstash. Open `/listings?city=Austin&state=TX`
   twice a few minutes apart; the RentCast "as of" timestamp should NOT advance on
   the 2nd view (served from the shared 24h cache/counter), and usage shouldn't jump.
2. **Kill switch** — set `LOTLINE_KILL_SWITCH=on`, redeploy: the app must fall back
   to the demo dataset with no paid API calls. Then unset.
3. **AI doesn't time out** — open a property, run the Inspector; it should return
   within the 60s function budget (vision on a real-photo listing).
4. **No secrets shipped** — `.env.local` is gitignored and never in the repo (verified).
5. **Cron auth works** — `curl -H "Authorization: Bearer $CRON_SECRET" https://<app>/api/cron/gov-refresh`
   returns a JSON summary (`{"ok":true,"watchlist":…}`); the same URL without the
   header returns 401. Vercel → Project → Settings → Cron Jobs shows the daily
   08:00 UTC run after the first deploy.

## The /intel public-records engine is local-only

`/intel` reads a SQLite database (`engine/data/engine.db`) written by the Python
ingestion engine (`engine/` — see `engine/README.md`), which runs on a separate
machine via launchd. That file never exists on Vercel, so in production
`/api/intel/feed` returns `available: false` and `/intel` renders its honest
empty state. **Caveat:** the empty-state `reason` currently suggests running
local CLI commands (`uv run python -m lotline_engine init …`) — developer-facing
copy a production visitor would see verbatim. Acceptable for a private beta;
otherwise hide the `/intel` nav link in prod, or (small code change in
`src/app/api/intel/feed/route.ts`) branch the reason on `VERCEL`/`NODE_ENV` so
production says the engine runs on a separate machine and is not connected to
this deployment.

## Known serverless caveat (fine for a private beta, revisit at scale)

The read-through file caches (`.rentcast-listings-cache.json` 24h, `.gov-data-cache.json`
7d, `.enrichment-cache.json` 12h) also can't persist on the read-only FS, so each
cold instance re-fetches. The **spend caps still protect your budget** (that's the
point of Upstash), but for higher traffic move these read-through caches into `kv`
too. For a ~5-agent private beta, the caps are the safety net that matters.
