# LOTLINE — Super Prompt & Build Spec

> The single source of truth for this build. Every page, component, and agent must conform to this document.

## 1. Product

**Lotline** is a premium property-intelligence web app for **real estate agents** (and investors/developers).
It answers, for any property: *what is it worth, what does it cost to own, and what would it cost to fix?*

Five pillars:
1. **Comparable prices (Comps / CMA)** — find similar nearby sales, adjust them, reconcile to a value.
2. **Property tax detail** — assessed value, effective rate, tax history, projected bill.
3. **Full property details** — beds/baths, sqft, lot, year, features, sale history, schools, map.
4. **Investment math** — mortgage, cap rate, cash-on-cash, NOI, 1% rule, ROI, hold cost.
5. **Damage & remodel estimator** — pick the scope (roof, kitchen, baths, systems…), get a costed
   line-item budget with low/high range and an ARV (after-repair value) uplift.

## 2. Non-negotiable: Honesty (NO hallucination)

- There are **no live API keys** in this environment. The app ships on a **clearly-labeled demo dataset**.
- Every data surface must be honest that it is demo data — never present sample numbers as real MLS records.
  Use the `<DataSourceBadge>` / demo banner. The word "Demo" must be visible wherever data is shown.
- All real sources are wired as **swappable adapters** behind `getProvider()` and env vars:
  `MLS`, `PropertyRadar`, `ATTOM`, `RentCast`, plus Google Places for address search. When keys are
  added, the app goes live with **no code rewrite**. This is documented in the README.
- Do not invent real photos, real owner names, or real parcel numbers. Addresses/data are synthetic and
  deterministic (seeded), and the UI says so.

## 3. Design language — "$100k website"

- **Mood:** Architectural Digest × Bloomberg terminal. Cinematic, dark-first, data-dense but breathtaking.
- **Palette:** deep ink canvas; **teal** (trust/primary) + **azure** (action) accents; **emerald** = gain/good
  deal; **amber/rose** = risk/tax burden; **champagne** hairline accents for luxe. (Tokens in `globals.css`.)
- **Type:** `Fraunces` (editorial display serif, big headlines & figures) + `Inter` (UI/body) +
  `Geist Mono` (tabular numerics). Numbers always tabular.
- **Motion:** Lenis smooth scroll + `motion` (Framer). Scroll-driven reveals, parallax, number count-ups on
  in-view, sticky/pinned scrollytelling, magnetic buttons, animated map pins, charts that draw on scroll.
  Always respect `prefers-reduced-motion`.
- **Charts:** Recharts — comps scatter ($/sqft × price), price-trend area, tax-history bars, investment
  donut/waterfall, remodel cost breakdown. Themed to the palette, animated.

## 4. Routes

| Route | Purpose |
|-------|---------|
| `/` | Cinematic landing — hero search, scrollytelling of all 5 pillars, stats, CTA. The showpiece. |
| `/search` | Explore properties — Google Places autocomplete (mock fallback), filters, map, result cards. |
| `/property/[id]` | **Core.** Hero, gallery, details, comps/CMA, tax, investment calculators, remodel estimator. |
| `/cma/[id]` | Print-friendly Comparable Market Analysis report (light "paper" theme, shareable). |
| `/dashboard` | Agent workspace — saved properties, recent activity, portfolio snapshot. |
| `/api/places` | Server route handler proxying Places (keeps key secret; mock when no key). |

## 5. Architecture / conventions

- Next.js 16 App Router, TypeScript, Tailwind v4, `src/` dir, alias `@/*`.
- **Next 16:** `params`/`searchParams` are **Promises** — `await` in server components, `use()` in client.
- Server Components by default; add `'use client'` only for interactivity (motion, calculators, charts).
- **No `Math.random()` / `Date.now()` during render** — all synthetic data is precomputed deterministically
  at module load (seeded PRNG) to stay SSR-safe (no hydration mismatch).
- Data access ALWAYS via `@/lib/providers` (`getProvider()`), never reach into the raw dataset from a page.
- Money/number formatting ALWAYS via `@/lib/format`.
- Class merging via `cn()` from `@/lib/cn`.
- Property images are **deterministic generative gradients** (`<PropertyImage>`), not external photos —
  offline-safe and honest (they read as intentional architectural art, never fake listing photos).
- Accessibility: 44px touch targets, visible focus rings, alt text, labelled inputs, 4.5:1 contrast,
  `prefers-reduced-motion`. No emoji as icons — use `lucide-react`.

## 6. File map (contract)

```
src/lib/        cn.ts · format.ts · types.ts · prng.ts
  data/         properties.ts (seeded dataset) · cost-tables.ts
  analysis/     comps.ts · investment.ts · remodel.ts · taxes.ts
  providers/    index.ts (getProvider) · mock.ts · stubs.ts · places.ts
src/components/
  motion/       SmoothScroll · Reveal · CountUp · Parallax · Magnetic · Marquee · ScrollProgress
  ui/           Navbar · Footer · Button · Badge · Stat · Card · DemoBadge · Tabs · Section · PropertyImage · MapView
  charts/       CompsScatter · PriceTrend · TaxHistory · InvestmentDonut · RemodelBars
  property/     Gallery · DetailGrid · CompsTable · TaxPanel · InvestmentCalculator · RemodelEstimator
  sections/     Hero · PillarScrolly · CompsShowcase · TaxShowcase · InvestShowcase · RemodelShowcase · StatsBand · CTA
src/app/        layout · page · search/ · property/[id]/ · cma/[id]/ · dashboard/ · api/places/route
```

## 7. Definition of done

- `npm run build` passes clean (no type errors, no lint errors).
- Dev server renders every route with no console errors and no hydration warnings.
- All 5 pillars are interactive and visibly demo-labeled.
- Motion is smooth and reduced-motion-safe.
- README documents how to plug in real keys (MLS/PropertyRadar/ATTOM/RentCast/Google).
- Adversarial review (correctness, types, a11y, security, design consistency, data-honesty) passes.
