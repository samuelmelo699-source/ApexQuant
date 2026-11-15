# ModelCitizenApp (formerly APEXQUANT) — instructions for Claude

Read this before changing anything. It applies to whoever is working on the repo, from any Claude account.
The owner is **samuelmelo699**. README.md describes every feature in more detail.

## What this is
The app was renamed from APEXQUANT to **ModelCitizenApp** (logo: `img/`). Internal save keys stay `apexquant.*` on purpose, because renaming them would wipe users' saved data. Same for the Blobs store name `apexquant`.

A sports-betting model and simulator, live at https://modelcitizenapp.netlify.app (Netlify auto-deploys `main` from GitHub).
- The app is vanilla JS (no framework) in two halves that share globals:
  - `index.html`: the public page and the free code (game model, Simulator game lines, Slate, Team Ratings, Schedules, Model Report, Daily Recap, Roster Audit, bet tracker, memberships).
  - `src/pro.js`: the PRO code (player projection model `playerMarkets`/`applyMatchupLayer`/`nbaMinutesPlan`, Why panel + splits + defense, Prop Finder, Prop Outliers, ML outliers, First Basket, Prop Analyzer, Analyze, Player Lab, Matchup Sheet, Sim Breakdown, SGP, clips, auto-fill). The page loads it with `<script src="/api/pro.js">` right after its own script.
  - **Build step** (`npm run build` = `tools/build.mjs`, run by Netlify): copies only `index.html` (script minified), `img/`, `data/` into `dist/` (the published folder), and packs minified `src/pro.js` plus a stub into `netlify/functions/_pro_bundle.mjs` (generated, not in git). `netlify/functions/pro.mjs` serves `/api/pro.js`: full code while the paywall is off or to an active member (HttpOnly cookie `mc_acc`), the stub to everyone else.
  - Where new code goes: anything only PRO tabs/player props use → `src/pro.js`; anything the free page calls must exist in `index.html`, or get a stand-in in `src/pro-stub.js` (the build adds empty stand-ins for every other top-level PRO name, so free code calling a PRO function quietly does nothing for non-members). Top-level declarations must start at column 0 (the build reads them that way). Free code must never call PRO code while the scripts are still loading.
- `netlify/functions/`: server side (Netlify Functions v2 + Netlify Blobs).
  - `odds.mjs`: proxy to The Odds API with the key kept server-side. Shared cache in Blobs (strong consistency): every request is cached at least 60 s; `_c=<sec>` asks for longer (max 3600). Credit brakes: see Security.
  - `data.mjs`: server data (line snapshots, alerts, closing lines, the shared prediction log). `grade-cron.mjs`: grades that log hourly from ESPN.
  - `snapshot.mjs`: scheduled every 30 min (line movement / closing lines). Leave it alone unless asked.
  - `apisports.mjs`: API-Sports proxy.
- Data: ESPN public APIs (scoreboard, summary, gamelogs, rosters, injuries) are fetched directly from the browser and are free. The Odds API is paid and always goes through `/api/odds/*`.
- Netlify environment variables: `ODDS_API_KEY` (paid, credit-limited) and `APISPORTS_KEY`. Changing an env var needs a redeploy to take effect.

## Hard rules (the owner has set these; don't break them)
1. **The model's % never uses Vegas or betting lines.** `projection()` ignores the lines (the anchoring branch is `if (false && ...)`). Vegas numbers may be *shown next to* the model for comparison, but never fed into the sims or the model %.
2. **Don't touch the fair-odds display.** The owner cancelled that change.
3. **API keys never go in code, files, commits or chat.** They live only in Netlify env vars. If someone pastes a key in chat, don't use or store it, and suggest regenerating it.
4. **Protect Odds API credits.**
   - Sim Breakdown never calls The Odds API on its own: opening it, simulating and switching games cost 0 credits. It uses ESPN's free game line, prop lines already loaded elsewhere (`STORE.propBook`), and odds already cached in the browser (`sbPropsFromCache`). The only paid call is the **⬇ Load Vegas prop lines** button: one game, one per-event request through the shared cache with `_c=3600`. Loaded lines are kept and reused free for 1 hour (`SB_PROP_TTL`, `STORE.sbPropAt`); the proxy's `MAX_TTL` is 3600 for this. Odds autofill is blocked while that tab is open.
   - Prop Outliers covers NBA and NFL only, uses the shared `_c` cache, and de-dupes requests in flight (`olOddsGet`). Don't add sports or uncached calls.
   - Smart refresh fetches only what's needed: one game in the Simulator, the whole slate only in Prop Finder.
   - **Credit saver (owner asked for maximum savings) — except NBA, which the owner wants exactly as before** (15-min reloads via `ttlMin`, whole-slate auto props, game lines every 30 min, background job every 3 h + hourly before games). For every other sport: **props reload every 4 hours** (`ttlMin`), game lines every 60 min (`STORE.ol.ttl`, migrated from 15); no Odds API call runs while the site is hidden (guard in `oddsGet`/`olOddsGet`; the free events list is allowed); automatic prop loads only cover games starting within 12 h (NFL 48 h), the Refresh button or an open game loads any game; the app's own game-line pull happens only when the server copy is over an hour old and goes through the shared cache. Background job (`snapshot.mjs`): NBA every 3 h (+ hourly before games), NFL/NCAAB every 4 h, NHL/CFB every 6 h, plus one pull before games if the last is 2+ h old. Don't undo these without asking.
5. **Netlify credits: every push to `main` is a production deploy that costs 15 credits** (300/month on the free plan). When the credits run out, the whole site is paused until the billing cycle resets.
   - **Don't push to `main` until the owner says "push it"** (or clearly asks to deploy). Batch changes into one push.
   - For commits that don't change the site (docs, this file), put `[skip netlify]` in the commit message so Netlify skips the build.
   - Branch deploys and deploy previews cost 0 credits, so use a branch when the owner wants to preview something.
6. **Preview first when asked:** if the owner says "let me preview", show screenshots or a preview and wait for approval.
7. **Commits:** authored by whoever is doing the work. Don't put anyone's email address in files.

## How the code is organized (`index.html` + `src/pro.js`)
- Module prefixes: `SB` (Sim Breakdown), `SBN` (its NBA game engine), `AN` (Analyze), `TS` (Player Lab), `SC` (Schedules), `MS`/`MSN` (Matchup Sheet), `OL` (Prop Outliers), `OLQ` (`olOddsGet` dedupe), `PA` (Prop Analyzer), `GL`/`GLO` (moneyline outliers, switched off with `GLO_OFF`), `PRED` (prediction log), `GR` (finals/grading), `FS` (First Basket). `SGP` (Sim Breakdown same-game parlay), `SPL` (Why panel splits), `CLIP` (Sim Breakdown video export).
- `simulate(ev, P)` is seeded (`mulberry32(hashStr(eventId))`) and returns win %, medians, projections, and every sim's score (`simA` / `simH`).
- `playerMarkets(ev, sim)` gives per-player projections (`nba_pts`, `nba_reb`, `nba_ast`, `nba_3pm`, `nba_stl`, `nba_blk`, …).
- Views are listed in arrays like `for (const v of ['sim','slate',…,'breakdown',…])`. A new tab needs its section, a nav button, an entry in those arrays, the ticker-hidden list if relevant, and a viewNav handler.
- Tab order: Simulator, Slate & Edges, Player Lab, Prop Finder, Prop Outliers, Prop Analyzer, Sim Breakdown, First Basket, Team Ratings, Schedules, Daily Recap, Model Report, Roster Audit.

## Same-game parlay, splits, export clip (Nov 2026)
- **🧩 Same-game parlay** (Sim Breakdown): game legs are read off each sim's score; player legs keep the model's own % (`probAtLine`) and are tied to the sim through a Gaussian copula (`SGP_LOAD` = lean on team score / margin, `sgpRho` = links: same player, QB→receivers, shared touches). Book price is typed by the user; 0 Odds API calls. "Combos the sims like" = 2-leg pairs with the biggest lift (same-player pairs skipped).
- **🔀 Splits** (Why panel, `splitsHtml`): without teammates out tonight (their ESPN logs fetched if missing), vs defense tiers (model ratings), NBA pace / NFL blitz (scheme data), NBA rest, wins/losses. Tonight's matching rows are tagged.
- **🎬 Export clip** (Sim Breakdown, `clipOpen`): 35 s 1080×1920 canvas video recorded with MediaRecorder (MP4 where supported, else WebM), share sheet on phones. Shows the "most typical" sim (`clipTypical`). Team colors come from ESPN (`awayColors` / `homeColors` on events). No handle on the video. **NBA/NCAAB clips** (`D.sc.nba`, `clipNbaBox`): during the game, a live box score of the 10 players on the floor (`sbNbaFive`, rows light up when a player does something) with a game clock; after the final card, a full box-score page for both teams (MIN from on-floor time, PTS/REB/AST/STL/BLK, FG/3PT/FT, team totals). Box points always equal the sim's final score.

## NBA player projections (Nov 2026 fix)
- `nbaMinutesPlan`: minutes freed by an injured teammate count only for games he was still playing (`missedShare` over the team's last 8 games), go to players with room under their cap (`cap` = usual minutes + 5, max 40), never back to the player himself. A questionable player's own projection assumes he plays (95% of his minutes; props void if he sits).
- `applyMatchupLayer` NBA: every player's points (and threes) are scaled by `teamF` so the team's players add up to the team's projected points (clamped 0.82–1.12). Shown in `r.mx.teamF`.
- Sample-game engine (Sim Breakdown, clips): `sbNbaRotation` builds a minute-by-minute rotation from projected minutes (starters open halves and close games); shots, assists, rebounds etc. are handed out per minute (`pm`), so sample-game averages match the projections.

## Memberships / ModelCitizen PRO (built, switched OFF)
- Dormant until Netlify env `PAYWALL_ON=1`. While off, `/api/access` answers `paywall:false` and the site is fully free (nothing shows).
- Env vars when turning it on: `ACCESS_SECRET` (16+ random chars, signs tokens), `ACCESS_ADMIN_TOKEN`, `PRICE_MONTHLY`, `PRICE_ANNUAL`, `CHECKOUT_URL_MONTHLY`, `CHECKOUT_URL_ANNUAL`; later `BILLING_PROVIDER` (+ the provider's API key) once `_billing.mjs` is filled in.
- Server: `_access.mjs` (HMAC tokens, members in Blobs `members/<sha256(access key)>`, `requirePro`), `access.mjs` (`/api/access`, `/login`, `/me`, `/logout`, `/admin` add/revoke/reset), `_billing.mjs` + `billing-webhook.mjs` (provider stubs, not connected).
- **One device at a time**: each sign-in sets a new session id on the member; tokens with an older id get 401 `reason:"elsewhere"`. The page re-checks `/api/access/me` every 5 min and on tab focus, and any 401 `elsewhere` from an API call signs it out with a notice.
- PRO = tabs `props, outliers, analyzer, testing, breakdown, first` (`PRO_VIEWS`); server-side: Odds API player props (per-event odds or `player_*` markets), `/api/scheme`, `/api/apisports`. Free: Simulator, Slate & Edges (game lines), Team Ratings, Daily Recap, Model Report, Roster Audit.
- Client: `ACC` module at the top of the script (wraps `fetch` to send `x-access` on `/api/` calls), `#accChip` in the header, upgrade screen `accOpen()`.
- **PRO code protection**: the PRO half of the code (`src/pro.js`) is only downloaded by members (see the build step above). Sign-in/out reloads the page so `/api/pro.js` sends the right version (`window.MC_PRO` = `'full'` or `'stub'`); login and `/me` set the HttpOnly cookie, logout and a refused `/me` clear it, and `accReload` never repeats the same kind of reload within 8 s. With the stub, the Simulator's player-prop tabs and the Matchup Sheet show a 🔒 PRO card; game numbers are identical to the full version. The free game model in `index.html` stays readable (minified), by design.

## Security (built Nov 2026, on the `memberships` branch until deployed)
- **Per-IP limits enforced by Netlify** before a function runs: `config.rateLimit` in each function (odds 120/min, data 90, access 40, pro.js 30, scheme 30, apisports 30, scheme-upload 10, billing-webhook 60). Must stay plain object literals (Netlify reads config statically).
- **Odds API credits** (`odds.mjs`): only known query params are forwarded, max 40 markets/bookmakers and 4 regions per call, 60 s minimum cache, per-visitor budget `ODDS_IP_HOURLY` credits/hour (default 1000) and a site-wide `ODDS_DAILY_CAP` credits per UTC day (default 3000; `snapshot.mjs` isn't counted). Over a limit → last cached answer (`x-cache: STALE`) or 429. Counters live in Blobs `guard/*` (`_guard.mjs`). Set the two env vars to fit the plan.
- **Admin & sign-in**: admin password compared in constant time; 5 wrong tries per IP per 15 min (30 site-wide per hour) lock the admin endpoint; sign-in 10 tries / 10 min per IP across all instances. `ACCESS_SECRET` must be 32+ chars and `ACCESS_ADMIN_TOKEN` 24+, otherwise PRO stays locked / admin stays shut (fails closed).
- **Watermark**: each member's copy of the PRO code carries a code (constants `UI_REV`, `SYNC_TAG` reversed, `CACHE_SALT`). Leaked copy → `POST /api/access/admin {action:'trace', code}` names the member (Blobs `wm/<code>`).
- **Shared report card** (Model Report + Daily Recap) can't be faked:
  - `data.mjs` POST `/api/data/preds` keeps only known fields (`cleanPred`), drops any result a browser sends, checks each pick against ESPN's scoreboard (`_espn.mjs`, cached 10 min in Blobs `espnsb/*`), and refuses games that started or don't exist. It also takes the start time from ESPN, stamps server time, never touches a graded pick, and caps 30k picks per connection per day. ESPN unreachable → `retry` list, and the page resends those later.
  - `grade-cron.mjs` (hourly at :41) grades every due pick from ESPN's final box score (`final/<sport>:<eid>` in Blobs), marking `gs:'server'`. The page accepts server grades over its own (`mergePredLocal`).
  - The grading code is NOT duplicated: `tools/build.mjs` copies `parseFinal`, `gradeOne`, `STAT_OF_`, `fsResolver`… verbatim from `index.html` into `netlify/functions/_grade_bundle.mjs` (generated, not in git) plus `src/grade-shim.js`. If you rename one of those functions, update the name list in the build.
  - Optional lock: Netlify env `PREDS_WRITE_TOKEN` → only devices holding that key (Model Report → 🔑 Report-card logger key, saved as `apexquant.predsToken`) can add picks. Their picks (`src:'owner'`) can't be overwritten by anyone else.
  - Picks graded by browsers before this change stay as they were.
  - Tracked-bet list and record size are capped.
- **API-Sports**: `fresh` only bypasses cache for answers older than 10 min.
- **Payments**: `billing-webhook.mjs` accepts only signed calls (Standard Webhooks: `webhook-id`/`-timestamp`/`-signature`, secret `BILLING_WEBHOOK_SECRET`), 5-minute window, replays refused (`whk/<id>`); verified events go to `handleProviderEvent` in `_billing.mjs` (stub).
- Static pages send `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, a strict referrer policy (`netlify.toml`).
- Owner-side: 2FA on GitHub, Netlify, The Odds API and the email behind them; never paste secrets in chat; rotate any that leak.

## Ratings (all sports)
- Opponent-adjusted from this season's final scores (`fetchResultsRatings`), starting from last season as a prior. Blowouts are capped at a margin (NBA/CBB 30, NFL/CFB 28) **without changing the game total**, and the league scoring average uses the real scores.
- **College basketball prior** = last season's opponent-adjusted ratings at 80%, loaded from `data/cbb-prior-<lastSeason>.json` (raw standings ignore strength of schedule and badly squeezed spreads: Houston −12 vs Vegas −34). **Each November, build the new file:** `node tools/build-cbb-prior.mjs <season that just ended>` (e.g. 2027 in Nov 2027). It downloads ~160 days from ESPN, so run it where ESPN is reachable (a computer or a GitHub Action), commit the JSON, and deploy. Without the file the app falls back to the old standings method.
- Bump `RATINGS_VER` whenever the ratings method changes, so saved ratings are rebuilt right away instead of at the next daily refresh.

## Defense / scheme data (Why panel → "Defense he's facing")
- Free, no keys, no Odds API. `netlify/functions/_scheme.mjs` builds it: **NBA** from pbpstats.com opponent totals (shot zones, rim FG%, pace, turnovers…); **NFL this season** from nflverse FTN charting (blitz rate, pass rushers, box counts) joined to play-by-play.
- `scheme-cron.mjs` rebuilds it daily (10:17 UTC) into Blobs key `scheme/v1`; `scheme.mjs` serves it at `/api/scheme?sport=NBA|NFL`. The browser keeps it 12 h (`schemeGet`, `apexquant.scheme.*`).
- **NFL coverage (man/zone, Cover 0–9, pressure) is last season's**, shipped as `data/nfl-cover-<season>.json`. nflverse publishes a season's participation data after it ends (usually February). **Each February/March:** run the `scheme-data` GitHub Action (or `node tools/build-scheme.mjs <season that just ended>`), commit the new `data/nfl-cover-<season>.json`, and deploy.
- **NBA play types (NBA.com/Synergy)**: stats.nba.com blocks cloud servers (GitHub Actions and Netlify both time out), so the owner's Windows PC pulls them once a day: `tools/windows/nba-playtypes.ps1` (PowerShell + curl.exe, ~20 requests spaced 4 s apart; bursts get the IP throttled), set up with `tools/windows/install-nba-playtypes.ps1` (saves the upload password encrypted in `%USERPROFILE%\ModelCitizen`, schedules task "ModelCitizen NBA play types" daily 10:07 AM + at sign-in). It POSTs raw responses to `/api/scheme-upload` (`scheme-upload.mjs`, locked by Netlify env var `SCHEME_UPLOAD_TOKEN`), which parses them (`parseNbaPlaytypes`) into Blobs `scheme/nbapt`; `/api/scheme?sport=NBA` serves it as `nbapt`. Players are matched by name + team. If the PC is off, the site keeps the last upload.
- NFL players are matched by ESPN id (nflverse `players.csv` has `espn_id`); team codes LA→LAR, WAS→WSH (NFL) and GS/NY/SA/NO/UTAH/WSH → GSW/NYK/SAS/NOP/UTA/WAS (NBA).

## Page layout (Nov 2026 cleanup)
- Tab bar (`#viewNav`, pinned): Simulator · Slate & Edges | Prop Finder · Prop Outliers · Prop Analyzer · Player Lab | Sim Breakdown · First Basket | **More** (Daily Recap, Model Report, Roster Audit, and Team Ratings under "Runs in the background"; ratings update hourly on their own via `ensureDailyRatings`). The phone dropdown `#viewSelect` is kept hidden for code that mirrors it.
- **Slate & Edges** = "<Sport> Slate · date": one ranked list of today's game-line edges only (moneyline/spread/total, `gameMarketRows`); no player props (those live in Prop Finder), no per-game table; the game strip (`tickerCard`) is hidden there.
- **NBA only**: the old Schedules page is the "📆 NBA schedules & rest" panel at the top of Slate & Edges (open by default), with **🛌 Rest watch**: regulars (20+ min) who sat or lost minutes on the team's past 2nd nights of back-to-backs this season, from ESPN box scores (`scRestStats`).

## Gotchas already hit (don't reintroduce)
- Windows "animation effects off" (prefers-reduced-motion) used to skip the Sim Breakdown game and leave an empty court. The sample game and counters always animate.
- Safari: the ESPN teams endpoint can fail, so Schedules falls back to the hardcoded `SC_TEAMS`.
- Dates and rest days use Eastern Time (`scDay` / `scGap`), not UTC.
- NBA lineup slots are S1–S5 / B1–B5 (any position, official starters), not position-locked.
- Double-double hit rate means ≥10 in two categories, not >0.
- Netlify Blobs must use `consistency: 'strong'`, or the second request misses the cache.

## Testing
Cloud sandboxes usually can't reach ESPN or Netlify, so test with Playwright and mocked responses (route ESPN and `/api/odds/*` to fixtures). Run `npm run build` first, serve `dist/index.html`, and route `/api/pro.js` to `PRO_JS` (or `STUB_JS` to test a signed-out visitor with the paywall on) from `netlify/functions/_pro_bundle.mjs`. Check that no `/api/odds` requests fire where they shouldn't. On phone width (390px) check there's no horizontal scroll. When a linked computer with a browser is available, verify on the live site after deploying.
