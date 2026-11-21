# ModelCitizenApp (formerly APEXQUANT)

Single-page NFL / CFB / NBA / NHL simulator, prop outlier finder and bet tracker, using ESPN's public API and The Odds API.

Deploy: drag this folder (or the zip) into https://app.netlify.com/drop.

- Team ratings page: every NBA, NFL, NHL and CFB team's sliders, refreshed daily; today's games laid out slider-by-slider. All four are rated from this season's final scores, adjusted for every opponent's strength, starting from last season's ESPN standings at half weight (CFB: FCS opponents pooled). If a league's standings come back missing or impossible, the app rates from game results instead.
- Injuries: ESPN injury report applied automatically in stats mode (NBA by player scoring, NFL by position/depth, NHL by line/goalie); manual dropdowns add on top.
- Simulator: market-anchored by default (sliders = disagreement with the line); untick to use season-stat ratings from ESPN standings.
- Lineups: NBA/NHL from the last 3 ESPN box scores (starts + minutes / ice time); NFL from the ESPN depth chart (matched by id or name, rejected if it does not match the roster), then last-3-game volume (attempts, carries, targets); then season stat leaders; then experience (flagged). Player props blend each player's last 10 games with his role and tonight's team projection.
- NBA 20+ and 30+ points tabs: priced from the books' Over 19.5 / Over 29.5 alternate lines (best price across books).
- "Why ▾" under every player (now with a Matchup breakdown: opponent defense and its league rank (raw and schedule-adjusted), the opponent's last-5 defensive trend, opponent pace, your team's expected points from the betting lines, rest/back-to-backs, his season / last 5 / last 10, home-away split, games vs this opponent, minutes trend, injuries and the book price, each tile green or red for which way it pushes, plus a bottom line). Previously: every player in Player props, Prop finder, Anytime TD/goal and 20+/30+: the case for the over and for the under, each reason with its number (recent hit rate vs the line, trend, minutes, projected team points, game total, opponent defense rank, spread/blowout or game-script effects, injuries on both teams, what the book's price implies).
- Prop finder / Player props (NBA + NFL): book line + best over/under prices auto-filled from the sportsbooks (manual entries win).
  - 🔥 **Best in game**: the most likely prop to hit in each category (points, rebounds, assists…) for every game, on the side the model leans. Only props with a real sportsbook line count, skipping ones where the model and books are 25+ points apart. **🔥 Best per game only** shows just those. Every row gets a tier chip: 🟢 Strong (model ≥ 58% or EV ≥ +8%), 🟡 Lean, 🔴 Pass (model < 52% or EV < +3%), using the lower of the two.
- NHL player props (points, shots on goal, saves, anytime goal) now auto-fill from the books too.
- Game matching between ESPN and the books uses full team names; when two games could match (same mascots, same day) it refuses to guess.
- Prop outliers (NBA + NFL + NHL): one tab per sport — Scan only spends credits on the tab you're on; other tabs keep their last results. needs a key from the-odds-api.com. Fair prices from the other books' no-vig lines; Pinnacle weighted 3x; stale prices flagged/hidden; quarter-Kelly stakes.
- First scorer (NFL first TD, NBA first basket): every book's board via The Odds API (1 credit per game). Each book de-vigged across the whole field (power method; NFL leaves room for defense/special-teams TDs and no-TD), best price vs. the other books' consensus, ranked by EV, with a model estimate and tracking.
- Game lines (all four sports): with an Odds API key, moneyline/spread/total come from 10 books (about 3 credits per sport, refreshed at most every 30 min). Consensus main line, best price with the book named, and no-vig fair prices that the model anchors to. Without a key, ESPN's line is used; if ESPN posted no spread/total prices, the app says that -110 is assumed.
- ESPN data note: ESPN stopped accepting date-range scoreboard requests for NFL/NBA/NHL/CFB (HTTP 400). The app now asks one day at a time (NBA/NHL) or one week at a time (NFL/CFB). Finished days/weeks are cached in the browser. This fixed the CFB sliders and the multi-day NBA/NHL slate.
- NBA projections: per-minute rates (season, recent weighted) × projected minutes (recent minutes + minutes freed by injured teammates, back-to-back and blowout adjustments, official starting lineups when posted, capped at 240 team minutes) × scoring environment × opponent defense vs his position (guards / forwards / centers per minute, from the opponent's recent box scores).
- NFL/NHL: opponent defense vs pass and run (yards, attempts, catches, TDs) / shots and goals from recent box scores; NFL outdoor weather (wind, rain/snow, cold) lowers passing props.
- Auto-tuning: per market, the report card's graded results decide how much to trust the model vs the books' no-vig price (after 30 results; shown on the Bet tracker page; can be switched off).
- Line movement: every price is snapshotted; props show ▲/▼ moves under the book line and in the Why panel; game line moves show on the Simulator.
- Game conditions on the Simulator: weather, referees (with crew tendency from cached games), official NBA lineups.
- 📰 Daily recap: every game's result next to the model's pre-game numbers. Green = winning team, covering team, OVER, players over their line (or YES); red = losing team, non-covering team, UNDER, players under their line (or NO). Shows the model's % for each side and whether it leaned the right way, plus a daily tally. A background logger records all four sports (about every 30 min while the app is open), not just the one on screen.
- Auto-grading: tracked bets settle themselves from ESPN final box scores (game lines, every player prop, first TD / first basket from play-by-play; did-not-play = void). Anything that can't be confirmed is flagged for a manual check.
- Model report card (Bet tracker page): the app logs what the model predicted for every market with a real book price before each game, grades it after, and shows model vs market accuracy (Brier score), a calibration chart, and the ROI of betting every edge — overall and per market.
- Backup / Restore (Bet tracker page): one file with your API key, bets, prediction log and settings.
- UPDATING THE SITE: don't drop new zips on the Netlify Drop page (that creates a new site address, and the browser keeps saved data per address, so key + bets vanish). Open your existing site in Netlify > Deploys and drag the zip onto that page instead — same address, everything stays.
- Bet tracker: log bets, auto-capture closing prices ~15 min before start (app open) or by button, closing-line value, ROI, CSV export.
- Everything you enter (ratings, picks, prices, bets, API key) stays in your browser's local storage.

## College basketball (NCAAB)

Every Division I game is included (ESPN `groups=50`). Team ratings start from last season's standings and update from this season's final scores. Opponents outside Division I are pooled into one team. The sim covers moneyline, spread and total. NCAAB player props show up on the Prop outliers tab, priced against the other books only, since there's no college player model. To save credits, the props scan covers the next 24 hours, and games without props cost nothing.

## Prop analyzer (NBA)

The 📈 Prop analyzer page has tabs for Points, Rebounds, Assists, 3-pointers and PRA. For each player it shows the books' consensus line, the model's projection, the gap between them, the model's cover % (over or under), this season's over-under record at that line, the hit % over the last 10 games (or the season so far until a player has 10), and the books' no-vig over %. Tap a player for a chart of every game this season with a line slider for alt lines; hit % for the last 10, last 5 and season, and the model's over/under %, update as you slide. **Load lines** fetches the sportsbook lines (about 1 credit per market per game, cached).

## 💵 Bankroll Coach
Set your bankroll, unit size and a daily stop-loss, then build a parlay by typing each leg's odds from your book (and, optionally, the model's win %). It shows the parlay odds and payout, how often it should hit, how much the book keeps on it, a suggested stake in units (smaller for parlays), and warns you when a stake is too big, when you're chasing a loss, or when you've hit your stop-loss. Short lessons on units, the parlay vig, staking and betting responsibly are at the bottom.

## 🌏 B.League, KBL & NBL (More menu)
ESPN doesn't carry these leagues, so the model rates every team from this season's final scores (API-Sports, through the server: about one request per league every 6 hours). Pick a league, tap a game (or any two teams), type your book's spread, total and moneyline, and see model %, edge and EV for each side. For a game in progress, type the score, quarter and clock: the model adds the expected scoring for the time left. Live games update by themselves every 2 minutes (score, quarter and clock) while the page is open; you only type your book's live line. Live polling pauses on its own when your API-Sports plan is close to its daily limit. It never uses the betting lines and costs no Odds API credits. Needs the GitHub deploy with `APISPORTS_KEY` set.

## Soccer

The ⚽ Soccer button has a league dropdown covering the Premier League, La Liga, Serie A, Bundesliga, Ligue 1, MLS, Champions League, Europa League, Conference League, Championship, Eredivisie, Primeira Liga, Liga MX, Scottish Premiership and Brasileirão.
- Ratings: domestic leagues use this season's league table (goals for/against) blended with last season. European cups use the cup table blended with each club's domestic rating, shifted by a fixed league-strength table.
- The sim draws goals from a bivariate Poisson with a small shared component, so draws come out at realistic rates. Markets: 3-way moneyline (home/draw/away) and total goals. No spreads.
- Game-line outliers price the 3-way moneyline and totals. Quarter-goal totals are skipped.
- Player props (anytime goal, shots, shots on target, assists, to be carded) are priced against the other books only, with no player model. They're graded automatically from ESPN box scores.
- The background job doesn't save soccer lines, to save credits.

## Moneyline, spread & total outliers

A separate section under Prop outliers, with tabs for NFL, CFB, NBA and NHL. It checks each book's moneyline, spread (puck line for NHL) and game total (over/under) against the no-vig consensus of the other books. Spreads and totals only compare books at the same number. It costs about 3 credits per sport, or nothing when the lines were downloaded in the last 30 minutes or come from the background job. Tracked bets are graded automatically.

## Background job (optional, needs a GitHub deploy)

Drag-and-drop uploads only publish the page. To turn on the background job, deploy the site from GitHub.
Once that's done, every update you push goes live by itself, and the key lives on the server.

What it does every 30 minutes, even when nobody has the site open:
- Saves game lines (moneyline/spread/total, 10 books) for NFL, NBA, NHL and CFB every 3 hours, plus once in the hour before games. The app shows the movement and uses the newest snapshot instead of spending credits.
- Captures closing prices for your tracked prop bets about 30 minutes before start, so CLV is filled in even if you were not on the site.
- Optional prop alert scans (NBA and NFL) at hours you choose, with a push to your phone through the free ntfy app.
- Serves odds through `/api/odds/*` with the key stored on the server. No device needs the key pasted.

Netlify → Site configuration → Environment variables:
| Variable | Needed | Example | What it does |
|---|---|---|---|
| `ODDS_API_KEY` | yes | your key | The Odds API key (kept on the server) |
| `LINES_EVERY_HOURS` | no | `3` | hours between game-line snapshots |
| `ALERT_HOURS` | no | `12,17` | Eastern hours to scan props for outliers (blank = off) |
| `ALERT_MIN_EV` | no | `8` | minimum EV % for an alert |
| `NTFY_TOPIC` | no | a long random word | install the ntfy app and subscribe to the same word to get pushes |

Credits (approximate): game lines ≈ 3 per sport per snapshot (about 100–250 a day in season). Closing prices ≈ 1 per market per tracked game. Each alert scan ≈ 5 per game (about 60–80 for a full NBA night). The job only runs the parts you turn on.
The model's own predictions (recap, report card) are still logged when the app is opened before games.

## 🔍 Analyze (Prop outliers, NBA + NFL)
Each NBA prop card has an Analyze button that opens a matchup panel for that exact player, market, line and side:
opponent allowance of the stat (season, last 5/10/20, league average, rank, trend), allowance to his position,
hit rates of comparable players (same position, similar minutes) against that opponent, his own hit rate,
head-to-head over 3 seasons, charts and a 0-100 matchup score (30% defense/position, 25% comparable hit rate,
20% his form, 15% minutes/pace, 10% head-to-head; missing parts' weights are redistributed).
NFL: QB/RB/WR/TE from team rosters; comparable = same position with a similar workload (pass attempts, carries, targets or touches).
Data: this season's ESPN box scores for every team (fetched once, then only new games) and ESPN game logs.

## 🧪 PlayerLab (NBA + NFL player prop explorer)
Pick a game, player and market (points … turnovers, FT/FG/3PT attempted, double/triple double). The line is the
books' line (Load lines) or your own. Filters (Suggested / All Filters) narrow his game log: seasons (last 3),
last 5/10/20, minutes near his average, H2H, splits (home/away, won/lost, rest), opponent-rank bands (def vs
position, points allowed, pace, 3PM and rebounds allowed — this season's ranks, ±5 of tonight's opponent) and
minimum minutes/FGA/3PA/FTA. Shows hit rate, avg or median, avg diff and diff %, a chart, a splits table,
similar players vs tonight's opponent (line, result, diff %) and the full matchup panel.

## 📆 Schedules (NBA)
Every team's season schedule from ESPN (cached 6 hours) with back-to-backs flagged (red = 2nd night, amber =
1st night), 3-games-in-4-nights stretches and rest days. Pick a day (next 14) to see each game's rest
situation and ESPN's injury report (Out / Day-To-Day) for both teams; a team schedule table with season and
remaining B2B counts; and a league overview of remaining back-to-backs. Days are Eastern time.

## 📋 Matchup Sheet (Simulator, NBA + NFL)
Dropdown under Lines. *This game*: each team's starting five + top two bench with season averages (MIN, PTS,
REB, AST, 3PM, USG%) from this season's box scores; next to each stat, tonight's opponent's rank in that stat
allowed to the player's position over the last 14 days (1 = allows the least, 30 = the most; red→green);
the opponent defense's field-goal attempts allowed by zone (restricted, paint, midrange, corner 3, wing/top 3;
last 30 days, from ESPN play-by-play text); ML, spread, total and pace rank. *Slate projections*: PTS / REB /
AST / 3PM tables for every game — matchup rank, model projection, books' line, diff and diff %, sortable.
NFL: QB / top 2 RBs / top 3 WRs / TE with season per-game stats (CMP, ATT, pass yds/TD, rush yds; CAR, rush
yds, REC, rec yds, TD; TGT, REC, rec yds, TD, target share), each tagged with the opponent's rank in that stat
allowed to the position over its last 5 games; the opponent defense's pass/rush yards, pass/rush TDs and points
allowed ranks; plays-per-game rank. Slate projections: Pass / Rush / Rec yards and receptions.

## 🔬 Sim Breakdown (any sport)
Pick a game to see what the model's own simulation says, built from ratings, injuries and home edge with the betting lines blanked out. Opening this tab never calls The Odds API: it uses data already loaded, ESPN results (free) and the local prediction log, and odds autofill is switched off while it's open.
1. **Matchup ratings**: offense, defense, pace, last-10 form and injury cost for both teams, shown as side-by-side bars.
2. **One sample sim**: a single simulated game played out in broadcast style, with the score counting up by period ("One game proves nothing."). For the NBA it's a full game: the jump ball (tonight's likely jumpers and their tip records), alternating possessions, and every play credited to a real player using the model's projections (shots by points and threes, assists, rebounds, steals and blocks). It includes the first shot and first basket, a live box score (PTS/REB/AST/3PM/STL/BLK/FG next to each player's projected points), a play-by-play, players running sets on the court, and controls for pause, 1–8× speed and skip to final. The box score always adds up to the sim's final score.
3. **Margin histogram**: every sim's final margin, with away wins in coral to the left of zero and home wins in teal to the right, plus an animated sim counter. Positive margins are shifted down by 1 before binning so the bin next to zero isn't short.
4. **Results**: win probability, median margin and median total.
- **Vegas comparison**: ESPN's free line is shown next to the model's numbers: moneyline (no-vig %), spread (with how often the home team covers in the sims, plus an amber marker on the histogram) and total. It's display only, never fed into the sims, and costs no credits.
- **Overs & unders**: the game total at the Vegas line and ±2 alternate lines, with model over/under % next to Vegas no-vig %. Player props (PTS/REB/AST/3PM/PRA/STL/BLK, filterable by team) show the model projection, the line, model over/under % and the gap to Vegas. Prop lines that were already loaded (Simulator, Prop Finder, Prop Outliers) show up for free. **⬇ Load Vegas prop lines** (gold button above the props) fetches one game on request, about 1 credit per prop market, and the lines are then kept for 1 hour: tapping again or reopening is free until then, on any device. Rows without a line use the model's fair line.
- **🏀 Jump tips** (NBA, button next to the game search): tonight's games at a glance, real data only (ESPN box scores, free). It shows each team's usual jumper with his tip record, who wins the tip, who scores first, and all 10 starters with each player's chance to score the game's first points (his team's chance × how often he took the team's first shot recently). Tap a game to open its breakdown. The NBA sample game shows the same tip-off card under the court, plus a JUMP BALL banner during the tip, and each team's first shot in the sample game follows the real first-shot data.
- **NFL**: the sample game is a full football game, drive by drive. It starts with a coin toss, then runs, passes, sacks, punts, field goals, interceptions, fumbles, touchdowns, PATs, two-point tries and safeties, each credited to real players by their projections, on a field with a line of scrimmage, first-down marker and down & distance. It includes a live box score (pass, rush, rec, TD next to projected yards) and adds up exactly to the sim's final score. **🏈 First TD** (same button spot as Jump tips) shows this week's games with each team's chance to score the first TD and each skill player's chance, from real recent box scores only.
- **First TD scorer in all 20,000 sims** (NFL): every simulated game played to its first touchdown, giving each player's count and share, how often each team scored first, and how often there was no TD. This is the model's view, next to the real-data First TD card. Each player row also has the model's fair odds vs Vegas for First TD and Anytime TD (best price + no-vig %, with the gap) and his main yardage prop (projection, line, over/under %). The ⬇ Load Vegas TD & prop lines button fetches it all for one game (kept 1 hour).
5. **Not a sure thing**: a 100-dot grid with the underdog's wins in coral.
6. **Model vs. reality**: past graded games, showing the projection next to the actual score, misses included, plus running accuracy.

## Prop Outliers API budget
Prop Outliers and its moneyline tool cover **NBA and NFL only** (other sports can't trigger requests there; the
Simulator / Prop Finder line loaders are unchanged). Their Odds API calls go through `olOddsGet`: identical
requests in flight share one call, answers are reused in memory, and the server proxy keeps a shared cache
(Netlify Blobs) when the request carries `_c=<seconds>`: props reuse an answer up to your cache time (default
15 min; Refresh accepts ≤ 60 s), game lines 10 min, the free event list 10 min. Other sections never send `_c`,
so they behave exactly as before. The status line shows paid vs cached requests for each scan.

## 🔔 Phone alerts & app
Under **More → 🔔 Phone alerts & app**: install the site as an app (iPhone: Safari → Share → Add to Home Screen) and turn on push alerts for totals in the betting zone (optionally spread/moneyline edges), with sports, quiet hours and a daily cap. An open copy of the app (e.g. a laptop tab) checks every 20 minutes with free data and the server's saved lines, so it uses no Odds API credits. Alerts only: it never places bets.
