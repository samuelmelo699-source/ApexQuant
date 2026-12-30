# Anytime TD fit (yearly, August)
1. Download from nflverse releases into one folder: `play_by_play_<year>.csv.gz` (as `pbp_<year>.csv.gz`), `snap_counts_<year>.csv` (as `snap_<year>.csv`) for the last four seasons, and `players.csv`. The scripts read `/tmp/nv`; change the years at the top of each loop.
2. `python3 nfl-td-usage.py` (TD chance by distance, totals per player game → `xtd.json`), then `python3 nfl-td-model.py` (fit and check on the newest season → `atd.json`).
3. Write `netlify/functions/_tdprior.mjs` from them: `TD_FIT` = season, lg, pos, b, d, k, ks, rate; `TD_LAST` = last season by gsis id: [games with a snap, shares summed, chances summed, TDs].
