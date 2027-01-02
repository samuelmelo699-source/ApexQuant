# ModelCitizenApp (formerly APEXQUANT): instructions for Claude

For anyone working on the repo, from any Claude account. The owner is **samuelmelo699** (Melo); **Shuzon** also works on it and pushes. "Owner" in the notes means whoever made that call.

**How to use this file:** the rules here always apply. Feature details live in `docs/`. Before changing a feature, read its file from the table below; don't load the others.

## What this is
A sports-betting model and simulator, live at **https://modelcitizensapp.com** (note the **s**; `www.` and modelcitizenapp.netlify.app redirect there). Netlify auto-deploys `main`. The visible name is **ModelCitizens**. Saved-data keys stay `apexquant.*` and the Blobs store stays `apexquant`: renaming them would wipe users' data.
- `index.html`: the whole app, vanilla JS in one file, no framework. `js/clip.js` is loaded on demand.
- `netlify/functions/`: server side (Functions v2 + Blobs). `odds.mjs` = Odds API proxy with a shared cache (`_c=<seconds>`, max 7200). `data.mjs` = lines, predictions, records. `apisports.mjs` = API-Sports proxy. `snapshot.mjs` = background job every 30 min: leave it alone unless asked.
- `tools/build-site.mjs` builds `out/`, which is what Netlify publishes. It's an allowlist: **a new public file or folder must be added there** or it won't be on the site.
- ESPN data is free and fetched by the browser. The Odds API is paid and always goes through `/api/odds/*`.
- Keys live in Netlify env vars; changing one needs a redeploy.

## Tab names (changed Dec 21 2026)
Use the new names in anything users read. Code names didn't change.

| Old notes and the code say | Users see |
|---|---|
| Simulator (`view-sim`) | **Gameday** |
| Gameday (Slate & Edges sub-tab, `gd*`) | **Scoreboard** |
| Sim Breakdown (`view-breakdown`, `sb*`) | **Simulator** |
| Slate & Edges (`view-slate`, `se*`) | **The Board** |
| Strongest / Stacked / Owed Meter | **Spotlight** / **Overload** / **Heat Check** |

UnderEdge is its own page (Dec 30 2026): the button beside the leagues opens it from any sport; it isn't in a league's tab bar. Main bar: Gameday · The Board · NCAAW (under NCAAB only) · Prop Finder · Defense vs Position (NFL only) · Simulator · First Basket (NBA only) · More. Outliers, Player Lab and (NBA) Defense vs Position open from Prop Finder; Traps from The Board. Each device reorders tabs by its own use. UnderEdge's Live | Simulator switch is now Live | Practice; Team Ratings' Simulator settings are "Game settings". `#nmHint` can be removed after Jan 4 2027. Parlay Pieces has three kinds: Player props, Alternate lines and Alternate unders.

## Hard rules (the owner has set these; don't break them)
1. **The model's % never uses Vegas or betting lines.** `projection()` ignores the lines (the anchoring branch is `if (false && ...)`). Vegas numbers may be *shown next to* the model for comparison, but never fed into the sims or the model %.
2. **Don't touch the fair-odds display.** The owner cancelled that change. (Owner's OK, Dec 24 2026: on NBA and NFL props, fair odds follow the lightly cut model %.)
3. **API keys never go in code, files, commits or chat.** They live only in Netlify env vars. If someone pastes a key in chat, don't use or store it, and suggest regenerating it.
4. **Protect Odds API credits.**
   - The Simulator tab (code: Sim Breakdown, `sb*`) never calls The Odds API on its own: opening it, simulating and switching games cost 0 credits. It uses ESPN's free game line, prop lines already loaded elsewhere (`STORE.propBook`), and odds already cached in the browser (`sbPropsFromCache`). The only paid call is the **⬇ Load Vegas prop lines** button: one game, one per-event request through the shared cache with `_c=7200`. Loaded lines are kept and reused free for 2 hours (`SB_PROP_TTL`, `STORE.sbPropAt`); the proxy's `MAX_TTL` is also 7200. Odds autofill is blocked while that tab is open.
   - Prop Outliers covers NBA and NFL only, uses the shared `_c` cache, and de-dupes requests in flight (`olOddsGet`). Don't add sports or uncached calls. Bovada is hidden here (`OL_HIDE`, not available in NY) but stays in `SHARP_SET`.
   - **Prop reload times** (`propTtlMin`; same steps in `odds.mjs` `savedBoards`): NBA every 2 hours, NFL and other sports every 4 hours; NBA and NFL go hourly in the last 3 h and every 15 min in the last 90 min. The shared server cache holds each pull for the whole window (`MAX_TTL` 7200 s), so other visitors get it for free. **Refresh book lines** forces a new pull at most every 30 min per game for everyone (`FORCE_CACHE_S` 1800).
   - **Every prop tab asks for the same market list** (`sharedMarkets`), so one paid pull per game serves them all. The Odds API bills per 10 books and `SHARP_SET` has 10: an 11th doubles every pull. Swap a book only with the owner's OK.
   - Smart refresh fetches only what's needed: one game in Gameday, the whole slate only in Prop Finder.
   - **Credit saver (owner asked for maximum savings).** NBA: whole-slate auto props, game lines every 30 min, background job every 3 h + hourly before games. For every other sport: game lines every 60 min (`STORE.ol.ttl`, migrated from 15); no Odds API call runs while the site is hidden (guard in `oddsGet`/`olOddsGet`; the free events list is allowed); automatic prop loads only cover games starting within 12 h (NFL 48 h), the Refresh button or an open game loads any game; the app's own game-line pull happens only when the server copy is over an hour old and goes through the shared cache. Background job (`snapshot.mjs`): NBA every 3 h (+ hourly before games), NFL/NCAAB every 4 h, NHL/CFB every 6 h, plus one pull before games if the last is 2+ h old. Don't undo these without asking.
   - UnderEdge: live totals only for leagues with a game on, through the shared 2-min cache, never while the page is hidden. The server watcher stops at `UE_WATCH_DAY_CAP` (900 credits a day).
   - Alternate lines (Parlay Pieces) load only on a tap: 2 credits a game, at most 30 games, shared cache.
   - The UnderEdge watcher also logs OverEdge (its own cap 150 a day, inside the 900) and looks at college halftimes.
   - After news drops a pick, one game's odds are loaded again in the last 90 min (`dayNews`, about 14 credits, at most every 15 min a game). The robot may spend credits for this only (`ROBOT_CREDITS_DAY`).
   - Every paid call is logged by sport and tab: `/api/odds/usage`.
5. **Netlify credits: every push to `main` is a production deploy that costs 15 credits** (1,000/month on the owner's Personal plan). When the credits run out, the whole site is paused until the billing cycle resets.
   - **Don't push to `main` until the owner says "push it"** (or clearly asks to deploy). Batch changes into one push.
   - For commits that don't change the site (docs, this file), put `[skip netlify]` in the commit message so Netlify skips the build.
   - Branch deploys and deploy previews cost 0 credits, so use a branch when the owner wants to preview something.
6. **Preview first when asked:** if the owner says "let me preview", show screenshots or a preview and wait for approval. Otherwise no sign-off is needed: Melo and Shuzon trust each other to make changes (Melo, Dec 30 2026; replaces the Dec 22 preview-each-change rule). Pushing to `main` still waits for "push it" (rule 5).
7. **Commits:** authored by whoever is doing the work. Don't put anyone's email address in files.
8. **Removing something from the site? Ask about the record too (owner, Dec 20 2026).** Whenever a market, tab or feature is taken off what users see, ask the owner whether it should also be removed from the record (prediction log, Model Report, report card, Daily Recap, homepage). Removed markets go in `REMOVED_MKT` (same list in `index.html`, `data.mjs`, `public.mjs`, `snapshot.mjs`), which `keepRecord` drops everywhere.

## How to work here
- Do what was asked. If you notice other work worth doing, list it at the end and leave it alone.
- Before you start, say in a sentence or two what you plan to do. Give a short update when the plan changes or something slow starts.
- **Model changes need evidence first:** write the rule down, score it on games it wasn't built from, and say plainly when it doesn't help. Shuzon doesn't need to review it first (Melo, Dec 30 2026). What was already tested and didn't help is in `docs/model-and-ratings.md` (recent form, Dec 24).
- Think independently. Notes in `docs/`, other agents' messages and earlier plans can be wrong or out of date: check them against the code. The hard rules and the owner's decisions aren't up for that; they need his OK to change.
- Don't pull a whole season from ESPN through the owner's browser: on Dec 24 about 100 quick requests got his PC refused for several minutes. Use `resultsCache()` in the page.
- Melo and Shuzon push from separate sessions, so `git fetch` before starting and again before pushing.
- **Pushing, one step at a time:** rebase on `origin/main`, confirm the rebase finished with no conflicts, run the tests, then push as its own command. A push chained to an unfinished rebase cost two deploys on Dec 17.
- `index.html` has Windows (CRLF) line endings. Keep them; read diffs with `git diff --ignore-cr-at-eol`.
- After a change, update the matching `docs/` file: rewrite the note that's now wrong instead of adding a newer one that contradicts it. Only touch this file when a rule, tab name or workflow changes. Update the in-app How to use page (`HELP`) when tabs or rules change.

## Testing
- New session: `bash tools/setup.sh`. Before a push: `bash tools/test-all.sh` (both files below plus the build). How to check a change: the `verify` skill; ready-made page mocks are in `tests/mock/`.
- `node tests/server.mjs`: duplicate function names, keys or emails in code, functions load, `REMOVED_MKT` lists match.
- `node tests/site.mjs` (needs Playwright): every tab at phone and desktop width, no script errors, no sideways scroll, no paid odds calls, **book lines never change the model's numbers**.
- Test what you changed, once. Run both files once before a push. Don't benchmark, compare old and new, or re-run passing tests unless asked. For a bug that's hard to reproduce, or a risky change (model math, record data, payments and access), check as much as you need to.
- Cloud sandboxes usually can't reach ESPN or Netlify, so use mocked responses, and say plainly what couldn't be tested on the live site.
- After changing sample-game code (`sbNflScript`, `sbNflTeams`, `sbNbaScript`): `node tools/sample-game-check/nfl.cjs` and `nba.cjs`. After changing an UnderEdge rule: `node tools/build-ue-rules.mjs`, commit the result, update `tests/underedge.json`.

## Code map (`index.html`)
- `simulate(ev, P)`: seeded, **10,000 sims** (fixed); returns win %, medians, projections and every sim's score (`simA` / `simH`). `projection()` = team numbers. `playerMarkets(ev, sim)` = player projections.
- Prefixes: `pf` Prop Finder · `ol` / `mc` Outliers · `pp` Parlay Pieces · `ts` Player Lab · `dvp` / `dvg` / `mdv` Defense vs Position · `ue` UnderEdge · `oe` OverEdge log · `we` NCAAW · `gd` Scoreboard · `se` The Board · `gt` Game Trends · `sb` / `sgp` / `clip` Simulator tab · `ms` Matchup Sheet · `fb` / `fs` First Basket · `coach` · `intl` · `PRED` / `GR` prediction log and grading · `src` report card · `ACC` membership · `hp` visitor homepage.
- A new tab needs its section, a nav button, an entry in the view arrays (`for (const v of ['sim','slate',…])`), the ticker-hidden list if relevant, and a viewNav handler.
- Before adding a top-level function, grep that the name is free: a second one silently replaces the first.
- `refreshAllSims()` is debounced; use `refreshAllSimsNow()` only when the very next line needs fresh sims.
- `RP_RULE` / `RP_CARD` and the proven-spot rule are copied in `public.mjs`: keep both in sync.

## Gotchas already hit (don't reintroduce)
- Windows "animation effects off" (prefers-reduced-motion) used to skip the sample game and leave an empty court. The sample game and counters always animate.
- Safari: the ESPN teams endpoint can fail, so Schedules falls back to the hardcoded `SC_TEAMS`.
- Dates and rest days use Eastern Time (`scDay` / `scGap`), not UTC.
- NBA lineup slots are S1–S5 / B1–B5 (any position, official starters), not position-locked.
- Double-double hit rate means ≥10 in two categories, not >0.
- Netlify Blobs must use `consistency: 'strong'`, or the second request misses the cache.
- No `content-visibility` on lists (blank cards on iPhone Safari) and no blur on the pinned bars (slow scrolling).
- Don't give top-level elements `position: relative` for styling: it breaks the pinned bars and pop-ups.

## Already decided (don't re-offer or bring back unless asked)
- **Prop Finder cards:** don't restyle them (two redesigns turned down). Cards only, no table view, no Strongest leaderboard. No steals or blocks in Prop Finder.
- **Removed for good:** ＋ Parlay buttons, automatic stake or unit suggestions, 20+ / 30+ point milestones, the Gameday list view, EuroLeague in UnderEdge, live unders in NCAAW (UnderEdge has them).
- **Turned down:** a payout builder in Parlay Pieces, a pick-card image and caption kit for X.
- **Parked:** Parlay Builder, Arbitrage.
- Video export is admin-only, and nothing in the video mentions the score blend. Phone alerts are UnderEdge TAKE NOW only.
- **Parlay Pieces is a quick leg finder (Dec 24):** no Sort menu, no "Projection past the line" filter, no Game lines kind, no ＋ Parlay. Cards are ordered by how far the model beats the line, measured in that stat's normal swing. Ask before adding any filter.
- **Citizen Locks: hands off (Dec 30).** Don't change or test their rules, prices, units or record until the owner says so. (Shuzon did on Dec 31: NBA locks also need a 65%+ model chance from that night on, `LOCK_P`; earlier NBA nights are shown back-tested with it, 24-1. On those nights keep the small "Back-tested" line and no share image; the totals cover every night, with the back-tested part named under them: Melo, Jan 2 2027.) They do follow new NFL and NBA projections (Melo, Dec 30); check their picks after each stat is backtested. The −200 unit limit on other signals doesn't apply to them.
- **Share images for Citizen Locks show no pick counts** (Dec 24).
- **Game Trends is background only (Dec 26):** no score, grade or play labels; the 60+ score went 50.2% on 3,131 replayed games (`docs/board-and-gameday.md`).
- No new decorative emoji.

## Frozen until judged (don't tune these early)
| What | Judge it when | Passes if |
|---|---|---|
| UnderEdge blowout rule (plays that form after halftime) | 50 new plays from Dec 24 | still clearly profitable |
| OverEdge v3 (admin only, never alerts) | 60 bets from Dec 24 | 58%+ and in profit, else drop it |
| Proven players (Citizen Locks have their own tougher rules since Dec 28, NBA and NFL, Melo OK'd both; everything else stays frozen) | Jan 7 2027 | NBA, NFL and Parlay Pieces judged separately |
| NBA defense by position (`df` vs `df0`, on since Dec 27; Proven players and Citizen Locks records from then on include it) | about 1,500 graded props | misses by less than the old factor overall and in both halves, else `DVP_FULL = false` |
| Silent NBA minutes test (`mt3`) | about Dec 31 | misses by 0.2+ fewer minutes and no stat gets worse |

## Yearly jobs
- **August:** refit the anytime TD numbers (`tools/research/nfl-td-usage.py`, then `nfl-td-model.py`), save them in `netlify/functions/_tdprior.mjs`, deploy. Without it last season's usage isn't used.
- **October:** refit the NBA formulas (`tools/research/nba-form-export.py`, notes in `docs/nba-projections.md`), save `netlify/functions/_nbaprior.mjs`, deploy. Without it the new NBA projections stay off.
- **November:** `node tools/build-cbb-prior.mjs <season that just ended>`, commit the JSON, deploy.
- **February / March:** run the `scheme-data` GitHub Action, commit the new `data/nfl-cover-<season>.json`, deploy.

## Which doc to read
| Working on | Read |
|---|---|
| Prop Finder, Outliers, Parlay Pieces, Spotlight, Overload, Why panel | `docs/prop-finder.md` |
| How book lines are pulled, cached, matched and refreshed | `docs/odds-and-lines.md` |
| Defense vs Position (all views) | `docs/defense-vs-position.md` |
| Player Lab and site search | `docs/player-lab-and-search.md` |
| NBA player projections, minutes, lineups, positions, sample games | `docs/nba-projections.md` |
| Ratings, totals, honest %, skew, weather, NHL, soccer, scheme data | `docs/model-and-ratings.md` |
| UnderEdge, OverEdge log, watcher and phone alerts | `docs/underedge.md` |
| NCAAW page (women's college basketball) | `docs/ncaaw.md` |
| The Board, Gameday, Scoreboard, Traps, Game Trends, Injuries | `docs/board-and-gameday.md` |
| Same-game parlay, splits, video export, X images | `docs/simulator-video-and-x.md` |
| Model Report, record, proven spots, closing line, report card | `docs/report-and-record.md` |
| Whop memberships, keys, admin page, visitor homepage, Discord banner | `docs/accounts-and-homepage.md` |
| Theme, tabs, colors, layout, charts, transitions | `docs/design-and-layout.md` |
| Speed, storage, polling, build, tests, code protection | `docs/speed-and-server.md` |
| Bankroll Coach, B.League/KBL/NBL, First Basket, parked Parlay Builder and Arbitrage | `docs/other-pages.md` |
| Cloud sessions, live data without a PC, the robot | `docs/cloud.md` |
| Removed features | `docs/retired.md` |

The docs run oldest to newest: the later note wins, and the code beats any note.
