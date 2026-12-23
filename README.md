# Ethiopia Laptop Deal Finder

Find, score and track used-laptop deals in Addis Ababa, with prices in ETB.
Vite + React 19 + TypeScript + Tailwind CSS v4 + Recharts + `@google/genai` (Gemini).

> **Honesty rules built into the app**
> - Every listing has a `sourceType` badge: `LIVE_VERIFIED` (shown as LIVE), `WEB_SNIPPET`, `IMPORTED`, `MANUAL`, `DEMO`.
> - **Live listings** come from public Telegram laptop-shop channels, read by `scripts/fetch-telegram.ts` on a schedule. Each links to its individual post (`https://t.me/<channel>/<id>`), carries the post's real time, and has `lastChecked` set to when the fetcher read it. Fields the parser guessed are marked AI-EST.
> - Posts that say "price: ask" are skipped (they can't be scored) and counted per channel.
> - Jiji, Facebook, Instagram and TikTok are **not** fetched; use Quick Paste, CSV or the manual form for those.
> - DEMO sample data is no longer loaded by default (Settings → Load DEMO sample). It has fictional sellers and no post links.
> - Gemini answers are grounded in listings stored in the app and say when data is missing.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: add GEMINI_API_KEY
npm run dev                  # http://localhost:3000
npm run build                # type-check + production build into dist/
```

Without a key, every AI feature falls back to deterministic local logic (pattern parser, rule-based answers, local deal score).

## Live listings (Telegram)

```bash
npm run fetch:live      # writes public/live-listings.json
```

- Channels live in `scripts/channels.json` (19 Addis shop channels to start). Only public channels with a web preview (`t.me/s/<name>`) work.
- Optional `GEMINI_API_KEY` improves field extraction.
- The app loads `./live-listings.json` on start and every 30 minutes, merging new posts while keeping your saves, pipeline stages and notes.
- `.github/workflows/fetch-live-listings.yml` runs the fetcher every 5 hours and commits the file, so any host that deploys from the repo (Vercel, Netlify, Cloudflare Pages) serves fresh listings.
- Behind a proxy, run with `NODE_USE_ENV_PROXY=1`.

## Bring it into Google AI Studio

AI Studio's **Build** mode runs React + TypeScript apps and provides the Gemini key for you through `process.env.GEMINI_API_KEY` / `process.env.API_KEY` (this project's `vite.config.ts` passes both through, and `metadata.json` is included).

1. Open <https://aistudio.google.com> → **Build**.
2. Import the project. Depending on what your AI Studio version offers, either:
   - upload the zip (`ethiopia-laptop-deal-finder.zip`, which has no `node_modules`), or
   - push this folder to a GitHub repo and import it from GitHub, or
   - create a new app and paste the files in, keeping the same paths (`index.html`, `src/…`, `package.json`, `vite.config.ts`).
3. Run it. The sidebar shows "Gemini: key configured" once the key is picked up. Use **Settings → Test connection** to check.

If AI Studio expects a different entry layout, keep `index.html` at the root pointing at `/src/main.tsx`; that's the only entry point.

## The 13 sections

| # | Section | Highlights |
|---|---|---|
| 1 | Dashboard | KPIs (total, fresh < 5h, excellent, budget 1–4 counts, est. profit, active alerts), Best / Fresh / Cheapest / Highest profit lists, 14-day price trend |
| 2 | Discover Laptops | Keyword + natural-language search (Gemini → filters, or local parser), ETB budget tiers + custom range, freshness incl. "Last 5 Hours (Fresh)", spec filters, duplicate grouping, sort by score/price/profit/newest |
| 3 | Best Deals | Threshold chips (Excellent / Good+ / Fair+), fresh-only toggle |
| 4 | Price Comparison | Per-model min / median / avg / max, sample size, confidence (High ≥ 8, Medium ≥ 4, Low), cross-platform radar |
| 5 | Marketplace Sources | 6-source scan simulator with honest status, Quick Paste AI parser (AI-EST markers), CSV import/export/template, manual form with image URL + post URL |
| 6 | Saved Laptops | Side-by-side compare modal (up to 5), best value highlighted |
| 7 | Buying Pipeline | Kanban with drag-and-drop: Discovered → Shortlisted → Seller Contacted → Inspection → Negotiation → Purchased → Sold |
| 8 | Seller Intelligence | Trust tags (Trusted, Regular Seller, New Seller, Needs Verification, Avoid), notes, history; tags feed the deal score |
| 9 | Price Analytics | Brand, sub-city, RAM, CPU-gen scatter, platform share, label distribution, daily trend |
| 10 | Alerts | Rules, "Run 5-hour fresh check", automatic check every 5h **while the tab is open**, in-app notifications, Telegram/email placeholders |
| 11 | Profit Calculator | Total investment, net profit, margin, ROI, max buy price (target margin), break-even, risk level; prefill from any listing |
| 12 | AI Assistant | Q&A grounded in current listings (Gemini or local rules) + image Condition Inspection with a clear disclaimer |
| 13 | Settings | Custom budgets, Addis-only default, Gemini key/model + test, backend status, backup/restore, repair, remove DEMO, reset, Supabase/Firebase schema notes |

Every card: image (or "no photo" placeholder), seller avatar, relative time, FRESH < 5h badge, deal score + label + rationale, **Open Post** (only when a real link exists), **Update Link** (http(s) validation, rejects placeholder hosts, updates `lastChecked`), **Copy Link** (clipboard API with a fallback), compare and save. The detail modal adds the Cross-Platform Price Radar, specs with AI-EST markers, pipeline stage, source type and notes.

## How the deal score works (`src/lib/scoring.ts`)

Starts at 55, then:
- ±150 × the discount against the median of comparable listings (same model + RAM + storage, falling back to same model when there are fewer than 3)
- +5 for 16GB+ RAM, −6 for 4GB; +3 SSD / −5 HDD; +4 for CPU gen ≥ 10, −5 for gen ≤ 5
- condition adjustments; for-parts units aren't compared with working ones and are capped at 40
- seller trust: Trusted +6, Regular +2, Needs Verification −6, Avoid −25
- +3 if posted < 5h ago

Labels: Excellent ≥ 80, Good ≥ 65, Fair ≥ 50, otherwise Overpriced. Est. profit = expected resale (or 98% of market median) − price − default transport.

## Gemini usage (`src/lib/gemini.ts`)

All calls use structured JSON output (`responseMimeType: application/json` + `responseSchema`) except the free-text Q&A.

1. `aiNlToFilters` – natural-language search → filters
2. `aiParseListing` – Quick Paste → brand, model, CPU, gen, RAM, storage, ETB price, sub-city, condition, seller, URL, plus `estimatedFields`
3. `aiDealOpinion` / `aiAnswer` – opinions and Q&A grounded in the app's records
4. `aiInspectImage` – visible-condition inspection of an uploaded photo

Default model id is `gemini-flash-latest`; change it in Settings if needed.

## Data & storage

Everything is in `localStorage` under `eldf:state:v1`. Settings → **Repair data** validates and fixes stored records; **Export/Restore backup** moves data between browsers. See `docs/DATA_SCHEMA.md` for an optional Supabase or Firebase setup.

## Known limits of this version

- Only Telegram is fetched automatically. Other marketplaces need a backend or manual input.
- Telegram/email alert delivery is placeholder only.
- A browser-side Gemini key is visible to anyone using that browser; for public deployment, proxy Gemini calls through a backend.
- DEMO prices are rough illustrations, not market quotes.

## Deal Hunter MVP (separate Python app)

`deal-hunter-mvp/` holds a separate FastAPI + Telethon starter app. It is not part of the live website and the GitHub Pages build ignores it. To run it on your own computer, follow `deal-hunter-mvp/README.md`. It needs your own Telegram API ID and hash, so keep its `.env` and session file private. They are already in `.gitignore`.
