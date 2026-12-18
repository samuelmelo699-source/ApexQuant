"""MLB data job (owner, Dec 17 2026: pybaseball). Run daily by .github/workflows/mlb-data.yml.
Pulls Baseball Savant leaderboards for the latest season with pybaseball (free, no key) and POSTs them to the site's
/api/mlb-upload (locked with the SCHEME_UPLOAD_TOKEN secret, same value as in Netlify), which saves them in Blobs mlb/v1.
Nothing on the site uses it yet: it's the data base for the MLB section planned before opening day.
Usage: python tools/mlb/build_mlb.py [season] [--dry]   (env SITE_URL, UPLOAD_TOKEN)"""
import datetime as dt, json, math, os, sys, urllib.request
import pybaseball as pb

def season_default():
    t = dt.date.today()
    return t.year if t.month >= 4 else t.year - 1   # before April: last season's numbers

def clean(v):
    if v is None: return None
    if isinstance(v, float):
        if math.isnan(v) or math.isinf(v): return None
        return round(v, 4)
    if hasattr(v, 'item'):
        try: return clean(v.item())
        except Exception: pass
    return v

def rows(df, keep):
    cols = [c for c in keep if c in df.columns]
    return {'cols': cols, 'rows': [[clean(r[c]) for c in cols] for _, r in df.iterrows()]}

def grab(name, fn, keep, out, errs):
    try:
        df = fn()
        out[name] = rows(df, keep)
        print(f'{name}: {len(df)} rows')
    except Exception as e:  # one source failing doesn't stop the rest
        errs[name] = str(e)[:200]
        print(f'{name}: FAILED {e}')

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    year = int(args[0]) if args else season_default()
    out, errs = {}, {}
    who = ['player_id', 'last_name, first_name', 'year']
    grab('batXstats', lambda: pb.statcast_batter_expected_stats(year, 50),
         who + ['pa', 'bip', 'ba', 'est_ba', 'slg', 'est_slg', 'woba', 'est_woba', 'est_woba_minus_woba_diff'], out, errs)
    grab('pitXstats', lambda: pb.statcast_pitcher_expected_stats(year, 50),
         who + ['pa', 'bip', 'ba', 'est_ba', 'slg', 'est_slg', 'woba', 'est_woba', 'era', 'xera'], out, errs)
    grab('batEV', lambda: pb.statcast_batter_exitvelo_barrels(year, 50),
         who + ['attempts', 'avg_hit_angle', 'anglesweetspotpercent', 'avg_hit_speed', 'ev95percent', 'brl_percent', 'brl_pa'], out, errs)
    grab('pitEV', lambda: pb.statcast_pitcher_exitvelo_barrels(year, 50),
         who + ['attempts', 'avg_hit_angle', 'avg_hit_speed', 'ev95percent', 'brl_percent', 'brl_pa'], out, errs)
    grab('arsenal', lambda: pb.statcast_pitcher_arsenal_stats(year, 25),
         ['player_id', 'last_name, first_name', 'team_name_alt', 'pitch_type', 'pitch_name', 'pitch_usage', 'pa', 'ba', 'est_ba', 'slg', 'est_slg', 'woba', 'est_woba', 'whiff_percent', 'k_percent', 'put_away', 'hard_hit_percent'], out, errs)
    grab('speed', lambda: pb.statcast_sprint_speed(year, 10),
         ['player_id', 'last_name, first_name', 'team', 'position', 'sprint_speed', 'hp_to_1b'], out, errs)
    grab('oaa', lambda: pb.statcast_outs_above_average(year, 'all', 'q'),
         ['player_id', 'last_name, first_name', 'display_team_name', 'primary_pos_formatted', 'outs_above_average', 'fielding_runs_prevented'], out, errs)
    try:
        st = pb.standings(year)
        out['standings'] = [rows(df, list(df.columns)) for df in st]
        print(f'standings: {len(st)} divisions')
    except Exception as e:
        errs['standings'] = str(e)[:200]; print('standings: FAILED', e)
    body = json.dumps({'season': year, 'built': dt.datetime.now(dt.timezone.utc).isoformat(), 'data': out, 'errors': errs}).encode()
    print(f'{len(body)/1e6:.2f} MB, {len(out)} tables, {len(errs)} failed')
    if '--dry' in sys.argv or not out:
        return 0 if out else 1
    url, tok = os.environ.get('SITE_URL', 'https://modelcitizensapp.com').rstrip('/') + '/api/mlb-upload', os.environ.get('UPLOAD_TOKEN', '')
    tok = tok.strip()
    if len(tok) < 16: print('UPLOAD_TOKEN secret missing'); return 1
    if not tok.isascii(): print('The SCHEME_UPLOAD_TOKEN secret has non-plain characters (masked dots copied from Netlify?). Paste the real value.'); return 1
    req = urllib.request.Request(url, data=body, method='POST', headers={'content-type': 'application/json', 'x-upload-token': tok, 'user-agent': 'ModelCitizens MLB job'})
    with urllib.request.urlopen(req, timeout=60) as r: print(r.status, r.read()[:300].decode())
    return 0

if __name__ == '__main__':
    sys.exit(main())
