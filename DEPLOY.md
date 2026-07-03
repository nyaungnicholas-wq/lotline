# Deploying Lotline to Vercel

Next.js 16 (App Router, Turbopack). Vercel auto-detects the framework; `vercel.json`
only raises the API function timeout to 60s so the AI/vision routes don't 504.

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

**Already working locally — copy from `.env.local` if you want them live**
| Var | Purpose |
|---|---|
| `RENTCAST_API_KEY` | real for-sale listings (`/listings`) |
| `NVIDIA_API_KEY` + `LLM_MODEL` + `LLM_VISION_MODEL` | AI concierge + Inspector vision |
| `GOOGLE_PLACES_API_KEY` | address autocomplete **and** Street View photos (enable "Street View Static API" + "Places API (New)" on the key) |
| `ATTOM_API_KEY`, `REPLIERS_API_KEY` | public records / sandbox MLS |

**Caps & brakes (optional — sensible defaults exist)**
`RENTCAST_MONTHLY_CAP` (47) · `CLAUDE_MONTHLY_CAP` (300) · `STREETVIEW_MONTHLY_CAP` (1000) · `LOTLINE_KILL_SWITCH` (leave blank; set `on` to instantly force demo mode, no paid calls).

> Set every var for **Production** (and Preview if you want preview deploys live).
> The full annotated list is in `.env.example`.

## 3. Deploy

Push to `main` (or click **Deploy**). CLI alternative:

```bash
npm i -g vercel
vercel --prod
```

## 4. Post-deploy verification (do all four)

1. **Caps survive a cold start** — the whole point of Upstash. Open `/listings?city=Austin&state=TX`
   twice a few minutes apart; the RentCast "as of" timestamp should NOT advance on
   the 2nd view (served from the shared 24h cache/counter), and usage shouldn't jump.
2. **Kill switch** — set `LOTLINE_KILL_SWITCH=on`, redeploy: the app must fall back
   to the demo dataset with no paid API calls. Then unset.
3. **AI doesn't time out** — open a property, run the Inspector; it should return
   within the 60s function budget (vision on a real-photo listing).
4. **No secrets shipped** — `.env.local` is gitignored and never in the repo (verified).

## Known serverless caveat (fine for a private beta, revisit at scale)

The read-through file caches (`.rentcast-listings-cache.json` 24h, `.gov-data-cache.json`
7d, `.enrichment-cache.json` 12h) also can't persist on the read-only FS, so each
cold instance re-fetches. The **spend caps still protect your budget** (that's the
point of Upstash), but for higher traffic move these read-through caches into `kv`
too. For a ~5-agent private beta, the caps are the safety net that matters.
