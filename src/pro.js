'use strict';
/* ModelCitizen PRO code. Served by /api/pro.js (netlify/functions/pro.mjs): to members,
   or to everyone while the paywall is off. Shares the page's globals (classic script).
   Edit this file for PRO features; tools/build.mjs minifies it and builds the locked stub on every deploy. */
window.MC_PRO = 'full';

function playerMarkets(ev, sim) {
  const out = [];
  const sport = ev.sport;
  for (const side of ['away', 'home']) {
    const teamId = side === 'away' ? ev.awayTeamId : ev.homeTeamId;
    const abbr = side === 'away' ? ev.awayAbbr : ev.homeAbbr;
    const pts = side === 'away' ? sim.avgAway : sim.avgHome;
    const oppPts = side === 'away' ? sim.avgHome : sim.avgAway;
    const margin = pts - oppPts;
    const e = side === 'away' ? sim.pr.edgesAway : sim.pr.edgesHome;
    const slots = buildSlots(sport, teamId, ev).filter(s => s.ok);
    const defs = SLOT_DEFS[sport];
    const shareScale = key => { const all = defs.reduce((a, d) => a + (d[key] || 0), 0), got = slots.reduce((a, s) => a + (s[key] || 0), 0); return got > 0 ? Math.min(1.35, all / got) : 1; };

    const teamAvg = REG.auto[teamKey(sport, teamId)]?.pf ?? (REG.leagueTotal[sport] ?? SPORTS[sport].calibTotal) / 2;
    const roleOf = s => (effStatus(s.player) === 'questionable' ? 0.92 : 1) * s.usage;
    const add = (s, market, label, mean, sd, dist) => {
      const p = s.player;
      let basis = 'role';
      const lg = logSeries(sport, p.playerId, market);
      if (lg) {
        const env = Math.pow(clamp(pts / teamAvg, 0.6, 1.5), ENV_ALPHA[market] ?? 0.5) * roleOf(s);
        const k = sport === 'NBA' ? 3 : 2, obs = lg.mean * env;
        const prior = mean > 0 ? mean : obs;
        mean = (lg.n * obs + k * prior) / (lg.n + k);
        if (dist === 'normal') { const so = lg.n >= 4 && lg.sd !== null ? lg.sd * env : sd; sd = Math.max(sd * 0.6, Math.sqrt((lg.n * so * so + k * sd * sd) / (lg.n + k))); }
        basis = lg.box ? `box last ${lg.n} + role` : `last ${lg.n} + role`;
      }
      if (!(mean > 0)) return;
      const row = { id: `${sport}:${ev.eventId}:${p.playerId}:${market}`, eventId: ev.eventId, game: `${ev.awayAbbr} @ ${ev.homeAbbr}`, team: abbr, slot: s.slot,
        playerId: p.playerId, name: p.playerName, status: effStatus(p), market, label, mean, sd, dist, basis };
      row.fair = fairLine(row);
      out.push(row);
    };
    const addTd = (s, market, label, prob) => {
      const p = s.player;
      const lg = market === 'anytime_td' ? logSeries(sport, p.playerId, 'anytime_td') : null;
      if (lg) prob = (lg.n * lg.mean * Math.pow(clamp(pts / teamAvg, 0.6, 1.5), 0.5) + 4 * prob) / (lg.n + 4);
      out.push({ id: `${sport}:${ev.eventId}:${p.playerId}:${market}`, eventId: ev.eventId, game: `${ev.awayAbbr} @ ${ev.homeAbbr}`, team: abbr, slot: s.slot,
        playerId: p.playerId, name: p.playerName, status: effStatus(p), market, label, prob: clamp(prob, 0.005, 0.95), binary: true });
    };

    for (const s of slots) {
      const role = (effStatus(s.player) === 'questionable' ? 0.92 : 1) * s.usage; // books void props if a player sits, so no 25% haircut
      if (sport === 'NFL') {
        const teamTDs = pts * 0.105;
        const passAtt = clamp(34 * sim.pr.paceMult - 0.35 * margin, 24, 48);
        const rushAtt = clamp(26 * sim.pr.paceMult + 0.35 * margin, 16, 38);
        const catchK = shareScale('catch'), carryK = shareScale('carry');
        if (s.slot === 'QB') {
          const att = passAtt * role;
          const ypa = 6.9 + e.pass * 0.025;
          add(s, 'pass_yds', 'Pass yards', att * ypa, Math.max(38, att * ypa * 0.24), 'normal');
          add(s, 'pass_att', 'Pass attempts', att, 5.5, 'normal');
          add(s, 'pass_cmp', 'Completions', att * clamp(0.64 + e.pass * 0.0015, 0.5, 0.75), 4.5, 'normal');
          add(s, 'pass_td', 'Pass TDs', teamTDs * 0.6 * role, 0, 'poisson');
          add(s, 'pass_int', 'Interceptions', clamp(0.78 - e.pass * 0.01, 0.3, 1.4), 0, 'poisson');
          const qbRush = rushAtt * s.carry * role;
          add(s, 'rush_yds', 'Rush yards', qbRush * 4.6, Math.max(9, qbRush * 4.6 * 0.6), 'normal');
          addTd(s, 'anytime_td', 'Anytime TD', 1 - Math.exp(-teamTDs * 0.4 * s.carry * carryK * 1.3 * role));
        } else {
          const carry = s.carry * carryK * role, rec = s.catch * catchK * role;
          const ra = rushAtt * carry, rc = passAtt * 0.64 * rec;
          const ypc = 4.3 + e.rush * 0.02, ypr = s.group === 'WR' ? 12.6 : s.group === 'TE' ? 10.4 : 7.8;
          if (ra >= 1.5) {
            add(s, 'rush_yds', 'Rush yards', ra * ypc, Math.max(12, ra * ypc * 0.45), 'normal');
            add(s, 'rush_att', 'Rush attempts', ra, Math.max(2.4, ra * 0.28), 'normal');
          }
          if (rc >= 0.8) {
            add(s, 'rec', 'Receptions', rc, 0, 'poisson');
            add(s, 'rec_yds', 'Receiving yards', rc * (ypr + e.pass * 0.04), Math.max(12, rc * ypr * 0.55), 'normal');
          }
          addTd(s, 'anytime_td', 'Anytime TD', 1 - Math.exp(-teamTDs * (0.4 * carry + 0.6 * rec)));
        }
      } else if (sport === 'NBA') {
        const ptsShare = s.pts * role, p = pts * ptsShare;
        const pg = s.player.group, rk = pg === 'C' ? 1.5 : pg === 'G' ? 0.7 : 1, ak = pg === 'G' ? 1.4 : pg === 'C' ? 0.6 : 1;
        const reb = 44 * s.reb * rk * role * clamp(1 + (e.rush / 200), 0.85, 1.15);
        const ast = pts * 0.235 * s.ast * ak * role;
        add(s, 'nba_pts', 'Points', p, Math.max(4, p * 0.28), 'normal');
        const ptsRow = out[out.length - 1]?.market === 'nba_pts' && out[out.length - 1].playerId === s.player.playerId ? out[out.length - 1] : { mean: p, sd: Math.max(4, p * 0.28) };
        add(s, 'nba_reb', 'Rebounds', reb, Math.max(2, reb * 0.33), 'normal');
        add(s, 'nba_ast', 'Assists', ast, Math.max(1.5, ast * 0.38), 'normal');
        const pra = p + reb + ast;
        add(s, 'nba_pra', 'Pts + Reb + Ast', pra, Math.max(5, Math.hypot(p * 0.28, reb * 0.33, ast * 0.38)), 'normal');
        add(s, 'nba_3pm', 'Threes made', p * 0.11, 0, 'poisson');
        addTd(s, 'nba_20', '20+ points', 1 - normCdf((19.5 - ptsRow.mean) / sdEff({ ...ptsRow, market: 'nba_pts' })));
        addTd(s, 'nba_30', '30+ points', 1 - normCdf((29.5 - ptsRow.mean) / sdEff({ ...ptsRow, market: 'nba_pts' })));
      } else if (sport === 'NHL') {
        const f = Math.sqrt(pts / 3.05);
        if (s.group === 'G') {
          const shots = 29 * Math.sqrt(oppPts / 3.05);
          add(s, 'nhl_saves', 'Saves', Math.max(10, shots - oppPts), 5.2, 'normal');
        } else {
          const gl = pts * s.goal * role;
          add(s, 'nhl_sog', 'Shots on goal', s.sog * f * role, 0, 'poisson');
          add(s, 'nhl_pts', 'Points', gl + pts * 1.65 * s.ast * role, 0, 'poisson');
          addTd(s, 'nhl_goal', 'Anytime goal', 1 - Math.exp(-gl));
        }
      }
    }
  }
  try { applyMatchupLayer(ev, sim, out); } catch (e) { console.warn('matchup layer', e); }
  try { out.derived = derivedMarkets(out, sport); } catch (e) { out.derived = []; }
  return out;
}
// Extra prop markets built only from the model's own projections (no betting lines): combos, double-double,
// rush+rec yards, NHL assists. Used to give prop outliers a model %; not shown as rows in the props table.
function derivedMarkets(rows, sport) {
  const by = new Map(), extra = [];
  for (const r of rows) by.set(`${r.playerId}|${r.market}`, r);
  const mk = (base, market, label, fields) => { const row = { ...base, id: base.id.replace(/:[^:]+$/, ':' + market), market, label, basis: 'from the model\'s own projections', derived: true, ...fields };
    delete row.mx; if (!row.binary) { delete row.prob; row.fair = fairLine(row); } extra.push(row); };
  const sumN = (...rs) => ({ mean: rs.reduce((a, r) => a + r.mean, 0), sd: Math.hypot(...rs.map(r => r.sd || Math.sqrt(Math.max(r.mean, 0.5)))), dist: 'normal', binary: false });
  for (const pid of new Set(rows.map(r => r.playerId))) {
    const g = m => by.get(`${pid}|${m}`);
    const P = g('nba_pts'), R = g('nba_reb'), A = g('nba_ast');
    if (P && R && A) {
      mk(P, 'nba_pr', 'Pts + Reb', sumN(P, R)); mk(P, 'nba_pa', 'Pts + Ast', sumN(P, A)); mk(P, 'nba_ra', 'Reb + Ast', sumN(R, A));
      const ten = r => 1 - normCdf((9.5 - r.mean) / Math.max(sdEff(r), 0.8)), pp = ten(P), pr = ten(R), pa = ten(A);
      mk(P, 'nba_dd', 'Double-Double', { binary: true, prob: clamp(pp * pr + pp * pa + pr * pa - 2 * pp * pr * pa, 0.003, 0.97), dist: undefined, comps: [P, R, A].map(r => ({ mean: r.mean, sd: Math.max(sdEff(r), 0.8) })) });
      // blocks / steals: the player's own recent per-game rate (game logs), pulled toward a league-average prior
      for (const [m, label, prior] of [['nba_blk', 'Blocks', 0.5], ['nba_stl', 'Steals', 0.8]]) {
        const lg = logSeries(sport, pid, m);
        if (lg && lg.n >= 3) mk(P, m, label, { mean: Math.max(0.03, (lg.n * lg.mean + 3 * prior) / (lg.n + 3)), dist: 'poisson', binary: false });
      }
    }
    const RY = g('rush_yds'), CY = g('rec_yds');
    if (RY && CY) mk(RY, 'rush_rec_yds', 'Rush + Rec Yards', sumN(RY, CY));
    const NP = g('nhl_pts'), NG = g('nhl_goal');
    if (NP && NG) { const lamG = -Math.log(1 - clamp(NG.prob, 0.001, 0.95)); mk(NP, 'nhl_ast', 'Assists', { mean: Math.max(0.02, NP.mean - lamG), dist: 'poisson', binary: false }); }
  }
  return extra;
}
function defenseProfile(sport, teamId) {
  const key = `${sport}:${teamId}:${BOX.ver}`; if (DEF_MEMO.has(key)) return DEF_MEMO.get(key);
  const c = boxCache(), mine = { n: 0 }, lg = { n: 0 };
  const addTo = (T, A) => { T.n++; for (const [k, v] of Object.entries(A)) { if (k === 'n') continue; if (v && typeof v === 'object') { T[k] ||= {}; for (const [kk, vv] of Object.entries(v)) T[k][kk] = (T[k][kk] || 0) + vv; } else T[k] = (T[k] || 0) + v; } };
  for (const [k, b] of Object.entries(c)) { if (!k.startsWith(sport + ':')) continue; for (const [def, A] of Object.entries(b.allowed || {})) { addTo(lg, A); if (def === String(teamId)) addTo(mine, A); } }
  let out = null;
  if (mine.n >= 2 && lg.n >= 8) {
    out = { n: mine.n, f: {}, raw: {} };
    if (sport === 'NBA') {
      for (const g of ['G', 'F', 'C']) {
        const m = mine[g] || {}, L = lg[g] || {}; if (!(m.min > 0 && L.min > 0)) continue;
        const k = m.min / (m.min + 700);
        out.f[g] = {}; out.raw[g] = { min: m.min };
        for (const s of ['pts', 'reb', 'ast', 'tpm']) { const r = (m[s] / m.min) / (L[s] / L.min || 1); out.f[g][s] = 1 + (clamp(r, 0.6, 1.6) - 1) * k; out.raw[g][s] = { per36: m[s] / m.min * 36, lg36: L[s] / L.min * 36 }; }
      }
    } else {
      const k = mine.n / (mine.n + 4);
      for (const s of Object.keys(lg)) { if (s === 'n' || typeof lg[s] === 'object') continue; const pg = (mine[s] || 0) / mine.n, lpg = lg[s] / lg.n; if (!(lpg > 0)) continue; out.f[s] = 1 + (clamp(pg / lpg, 0.5, 1.7) - 1) * k; out.raw[s] = { pg, lpg }; }
    }
  }
  DEF_MEMO.set(key, out);
  return out;
}

/* ---------- NBA: per-minute rates × projected minutes ---------- */
function nbaRates(pid) {
  const lg = REG.logs[`NBA:${pid}`]; if (!lg?.games?.length) return null;
  const gs = lg.games.map(g => ({ min: statFrom(g.names, g.stats, ['minutes']) || 0, pts: statFrom(g.names, g.stats, ['points']) || 0, reb: statFrom(g.names, g.stats, ['totalRebounds', 'rebounds']) || 0,
    ast: statFrom(g.names, g.stats, ['assists']) || 0, tpm: statFrom(g.names, g.stats, ['threePointFieldGoalsMade', 'threePointsMade']) || 0, date: g.date })).filter(g => g.min > 0).slice(0, 20);
  if (gs.length < 3) return null;
  const w = gs.map((_, i) => Math.pow(0.9, i)), wm = gs.slice(0, 8).map((_, i) => Math.pow(0.8, i));
  const sum = (arr, f, ws) => arr.reduce((a, g, i) => a + ws[i] * f(g), 0);
  const minW = sum(gs, g => g.min, w), out = { n: gs.length, rate: {}, lastDate: gs[0].date };
  for (const s of ['pts', 'reb', 'ast', 'tpm']) out.rate[s] = sum(gs, g => g[s], w) / minW;
  out.min = sum(gs.slice(0, 8), g => g.min, wm) / wm.reduce((a, b) => a + b, 0);
  out.minSeason = gs.reduce((a, g) => a + g.min, 0) / gs.length;
  return out;
}
function nbaMinutesPlan(ev, teamId, sim) {
  // minutes for every healthy player with a log, + minutes freed by injured teammates
  const roster = teamRoster('NBA', teamId);
  const plan = new Map(), freed = [];
  // the team's last 8 games before tonight, newest first (same 0.8 decay as the minutes average): if a player already sat
  // these, his teammates' recent minutes already include his share, so freeing his minutes again would count them twice
  const t0 = new Date(ev.start).getTime(), recent = teamGames('NBA', teamId).filter(g => new Date(g.date).getTime() < t0 - 3 * 3600e3).slice(0, 8);
  const missedShare = pid => { const lg = REG.logs[`NBA:${pid}`]; if (!recent.length || !lg?.games?.length) return 0;
    const played = lg.games.filter(g => (statFrom(g.names, g.stats, ['minutes']) || 0) > 0).map(g => new Date(g.date).getTime());
    let w = 0, miss = 0; recent.forEach((g, i) => { const wi = Math.pow(0.8, i), gt = new Date(g.date).getTime(); w += wi; if (!played.some(d => Math.abs(d - gt) < 0.75 * 864e5)) miss += wi; });
    return w ? miss / w : 0; };
  for (const p of roster) {
    const r = nbaRates(p.playerId); if (!r) continue;
    const st = effStatus(p), fresh = 1 - missedShare(p.playerId);
    if (['out', 'inactive'].includes(st)) { if (r.min >= 10 && fresh > 0.05) freed.push({ id: p.playerId, name: p.playerName, min: r.min * fresh, group: p.group }); continue; }
    if (st === 'questionable') freed.push({ id: p.playerId, name: p.playerName, min: r.min * 0.35 * fresh, group: p.group, q: true });
    // nobody plays more than ~5 min over his usual load, or more than 40 (regular season)
    const cap = Math.min(40, Math.max(r.min, r.minSeason) + 5);
    // a questionable player's props are void if he sits, so his own projection assumes he plays (slightly limited);
    // his teammates still get his minutes weighted by the chance he sits (the 35% above)
    plan.set(p.playerId, { base: st === 'questionable' ? r.min * 0.95 : r.min, cap, group: p.group, add: 0, notes: [] });
  }
  if (freed.length && plan.size) {
    for (const f of freed) {
      // freed minutes go where there is room (bench and same-position players first), never back to the player himself
      const ws = [...plan.entries()].filter(([id]) => id !== f.id).map(([id, x]) => [id, Math.max(0, x.cap - x.base - x.add) * (x.group === f.group ? 1.6 : 1)]), W = ws.reduce((a, [, v]) => a + v, 0);
      if (!(W > 0)) continue;
      for (const [id, v] of ws) { const x = plan.get(id); const gain = f.min * 0.9 * v / W; x.add += gain; if (gain >= 0.8) x.notes.push(`+${gain.toFixed(1)} with ${f.name}${f.q ? ' (Q)' : ''} out`); }
    }
  }
  // back-to-back & blowout
  const start = new Date(ev.start).getTime(), last = teamGames('NBA', teamId).find(g => new Date(g.date).getTime() < start - 3 * 3600e3);
  const b2b = last && (start - new Date(last.date).getTime()) / 864e5 < 1.4;
  const mySp = teamId === ev.homeTeamId ? sim.avgAway - sim.avgHome : sim.avgHome - sim.avgAway;   // model's projected margin (negative = favourite), not the betting spread
  const confirmed = REG.pregame[`NBA:${ev.eventId}`]?.starters?.[String(teamId)];
  const starters = new Set(confirmed || buildSlots('NBA', teamId, ev).filter(s => s.player && /^S\d/.test(s.slot)).map(s => s.player.playerId));
  if (confirmed) {
    // official starting five posted: a usual starter coming off the bench loses minutes, a new starter gains them
    for (const [pid, x] of plan) {
      const isStarter = starters.has(pid), usual = x.base >= 26;
      if (usual && !isStarter) { x.add -= x.base * 0.2; x.notes.push('−20% not in the confirmed starting five'); }
      if (!usual && isStarter) { x.add += Math.max(4, x.base * 0.25); x.notes.push('+ confirmed starter tonight'); }
    }
  }
  for (const [pid, x] of plan) {
    let m = x.base + x.add;
    if (b2b && m >= 28) { m *= 0.97; x.notes.push('−3% back-to-back'); }
    if (Math.abs(mySp) >= 10) { if (starters.has(pid)) { m *= 0.95; x.notes.push('−5% blowout risk'); } else if (x.base >= 8) { m *= 1.1; x.notes.push('+10% blowout minutes'); } }
    x.min = Math.min(x.cap ?? 40, m);
  }
  // a team only has 240 minutes (48 × 5): scale down if the plan overshoots
  const tot = [...plan.values()].reduce((a, x) => a + x.min, 0);
  if (tot > 240) for (const x of plan.values()) x.min *= 240 / tot;
  return { plan, b2b };
}
function applyMatchupLayer(ev, sim, rows) {
  const sport = ev.sport;
  for (const side of ['away', 'home']) {
    const teamId = side === 'away' ? ev.awayTeamId : ev.homeTeamId, oppId = side === 'away' ? ev.homeTeamId : ev.awayTeamId, abbr = side === 'away' ? ev.awayAbbr : ev.homeAbbr;
    const D = defenseProfile(sport, oppId);
    const mine = rows.filter(r => r.team === abbr);
    if (sport === 'NBA') {
      const teamAvg = REG.auto[teamKey('NBA', teamId)]?.pf ?? 114, pts = side === 'away' ? sim.avgAway : sim.avgHome;
      const env = s => Math.pow(clamp(pts / teamAvg, 0.7, 1.35), { pts: 0.6, reb: 0.3, ast: 0.5, tpm: 0.6 }[s]);
      const { plan } = nbaMinutesPlan(ev, teamId, sim);
      const byPlayer = new Map(); for (const r of mine) { if (!byPlayer.has(r.playerId)) byPlayer.set(r.playerId, []); byPlayer.get(r.playerId).push(r); }
      // the players' points have to add up to the team's projected points: per-minute rates × minutes can overshoot
      // (a star's rate applied to minutes a teammate used to play), so scale every player's points to the team total
      let rawTeam = 0; const slotsT = buildSlots('NBA', teamId, ev);
      for (const [pid2, P2] of plan) { const R2 = nbaRates(pid2); if (!R2) continue; const pl2 = REG.players.get(playerKey('NBA', teamId, pid2)), g2 = pl2?.group && ['G', 'F', 'C'].includes(pl2.group) ? pl2.group : null;
        rawTeam += R2.rate.pts * P2.min * (slotsT.find(s => s.player?.playerId === pid2)?.usage ?? 1) * env('pts') * (g2 && D?.f?.[g2]?.pts ? D.f[g2].pts : 1); }
      const teamF = rawTeam > 0 ? clamp(pts / rawTeam, 0.82, 1.12) : 1;
      for (const [pid, prs] of byPlayer) {
        const R = nbaRates(pid), P = plan.get(pid), pl = REG.players.get(playerKey('NBA', teamId, pid)), g = pl?.group && ['G', 'F', 'C'].includes(pl.group) ? pl.group : null;
        if (!R || !P) continue;
        const usage = prs[0] ? (buildSlots('NBA', teamId, ev).find(s => s.player?.playerId === pid)?.usage ?? 1) : 1;
        const minutes = P.min * usage;
        const proj = {};
        for (const s of ['pts', 'reb', 'ast', 'tpm']) {
          const pf = g && D?.f?.[g]?.[s] ? D.f[g][s] : 1;
          proj[s] = R.rate[s] * minutes * env(s) * pf * (s === 'pts' || s === 'tpm' ? teamF : s === 'ast' ? Math.sqrt(teamF) : 1);
        }
        const w = clamp((R.n - 2) / 6, 0, 1);    // trust the per-minute model fully after ~8 games
        for (const r of prs) {
          const s = NBA_STATS[r.market];
          if (s) {
            const nm = w * proj[s] + (1 - w) * r.mean, ratio = nm / r.mean;
            r.sd = r.dist === 'normal' ? Math.max(r.sd * 0.75, r.sd * Math.sqrt(ratio)) : r.sd; r.mean = nm; r.fair = fairLine(r);
          } else if (r.market === 'nba_pra') {
            const nm = w * (proj.pts + proj.reb + proj.ast) + (1 - w) * r.mean, ratio = nm / r.mean;
            r.sd = Math.max(r.sd * 0.75, r.sd * Math.sqrt(ratio)); r.mean = nm; r.fair = fairLine(r);
          }
          // guardrail (his own stats, no betting lines): keep the projection within ~30% of his average this season
          if (s || r.market === 'nba_pra') {
            const lg = logAll('NBA', pid, r.market);
            if (lg && lg.length >= 3) {
              const avg = lg.reduce((a, x) => a + x.v, 0) / lg.length, band = Math.max(0.3 * avg, r.market === 'nba_3pm' ? 1 : 3);
              const capped = clamp(r.mean, Math.max(0, avg - band), avg + band);
              if (Math.abs(capped - r.mean) > 0.05) { r.capNote = `kept within 30% of his season average (${fmtN(avg)}); raw projection was ${fmtN(r.mean)}`; if (r.dist === 'normal') r.sd *= Math.sqrt(Math.max(capped, 0.5) / Math.max(r.mean, 0.5)); r.mean = capped; r.fair = fairLine(r); }
            }
          }
          r.mx = { min: minutes, minBase: R.min, minSeason: R.minSeason, notes: P.notes, pos: g, posF: g && D?.f?.[g] ? D.f[g] : null, defN: D?.n || 0, n: R.n, teamF };
          if (s || r.market === 'nba_pra') r.basis = `${minutes.toFixed(1)} min × per-min rate${r.capNote ? ' · capped near season avg' : ''}`;
        }
        const pr = prs.find(r => r.market === 'nba_pts');
        if (pr) for (const r of prs) if (r.market === 'nba_20' || r.market === 'nba_30') r.prob = clamp(1 - normCdf(((r.market === 'nba_20' ? 19.5 : 29.5) - pr.mean) / sdEff(pr)), 0.005, 0.95);
      }
    } else if (D && DEF_STAT[sport] || (sport === 'NFL' && weatherEffect(ev))) {
      const W = sport === 'NFL' ? weatherEffect(ev) : null;
      if (W) for (const r of mine) {
        const f = PASSING.has(r.market) ? W.pass : RUSHING.has(r.market) ? W.rush : 1;
        if (f !== 1 && r.mean) { r.mean *= f; r.fair = fairLine(r); r.wx = { f, why: W.why }; }
      }
      if (D && DEF_STAT[sport]) for (const r of mine) {
        const k = DEF_STAT[sport][r.market];
        if (k && D.f[k] && r.mean) { r.mean *= D.f[k]; if (r.dist === 'normal') r.sd *= Math.sqrt(D.f[k]); r.fair = fairLine(r); r.mx = { defStat: k, f: D.f[k], raw: D.raw[k], defN: D.n }; }
        if (r.market === 'anytime_td' && sport === 'NFL') {
          const fTD = ((D.raw.rushTD?.pg || 0) + (D.raw.recTD?.pg || 0)) / Math.max(0.01, (D.raw.rushTD?.lpg || 0) + (D.raw.recTD?.lpg || 0));
          const f = 1 + (clamp(fTD, 0.5, 1.8) - 1) * D.n / (D.n + 4);
          r.prob = clamp(1 - Math.pow(1 - r.prob, f), 0.005, 0.95); r.mx = { defStat: 'TDs', f, defN: D.n };
        }
        if (r.market === 'nhl_goal' && D.f.goals) { r.prob = clamp(1 - Math.pow(1 - r.prob, D.f.goals), 0.005, 0.95); r.mx = { defStat: 'goals', f: D.f.goals, raw: D.raw.goals, defN: D.n }; }
      }
    }
  }
  return rows;
}
const PASSING = new Set(['pass_yds', 'pass_td', 'pass_cmp', 'pass_att', 'rec', 'rec_yds']), RUSHING = new Set(['rush_yds', 'rush_att']);
function logValues(sport, pid, market) {
  const lg = REG.logs[`${sport}:${pid}`];
  if (!lg?.games?.length) return null;
  const base = market === 'nba_20' || market === 'nba_30' ? 'nba_pts' : market === 'nhl_goal' ? null : market;
  const games = lg.games.filter(g => sport !== 'NBA' || (statFrom(g.names, g.stats, ['minutes']) ?? 1) > 0).slice(0, 10);
  const out = [];
  for (const g of games) {
    const v = base ? logVal(sport, g, base) : null;
    if (v === null || v === undefined) continue;
    out.push({ v, min: sport === 'NBA' ? statFrom(g.names, g.stats, ['minutes']) : null });
  }
  return out.length ? out : null;
}
// every game this season (most recent first) with opponent + home/away
function logAll(sport, pid, market) {
  const lg = REG.logs[`${sport}:${pid}`];
  if (!lg?.games?.length) return null;
  const base = market === 'nba_20' || market === 'nba_30' ? 'nba_pts' : market === 'nhl_goal' ? null : market;
  if (!base) return null;
  const out = [];
  for (const g of lg.games) {
    const mins = sport === 'NBA' ? statFrom(g.names, g.stats, ['minutes']) : null;
    if (sport === 'NBA' && mins !== null && mins <= 0) continue;
    const v = logVal(sport, g, base);
    if (v === null || v === undefined) continue;
    out.push({ v, min: mins, opp: g.opp || '', oppId: g.oppId || '', home: g.home, date: g.date, res: g.res || '' });
  }
  return out.length ? out : null;
}
const avgOf = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const ord = n => `${n}${(n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const fmtN = (x, d = 1) => Number.isInteger(x) ? String(x) : x.toFixed(d);
function findPropRow(id) {
  const sim = APP.simCache.get(id.split(':').slice(0, 2).join(':'));
  return sim ? { sim, r: sim.players.find(x => x.id === id) } : null;
}
function explainProp(id) {
  const hit = findPropRow(id); if (!hit?.r) return null;
  const { sim, r } = hit, ev = sim.ev, sport = ev.sport, L = sim.P.lines;
  const side = r.team === ev.awayAbbr ? 'away' : 'home', isHome = side === 'home';
  const teamId = side === 'away' ? ev.awayTeamId : ev.homeTeamId, oppId = side === 'away' ? ev.homeTeamId : ev.awayTeamId;
  const oppAbbr = side === 'away' ? ev.homeAbbr : ev.awayAbbr, myAbbr = r.team;
  const U = WHY_UNIT[r.market] || '', TU = UNIT[sport], over = [], under = [], notes = [], facts = [];
  const add = (lst, w, t) => lst.push({ w, t });
  const fact = (label, value, lean = null, sub = '') => facts.push({ label, value, lean, sub });
  const d1 = sport === 'NHL' ? 2 : 1;
  // ---- the line being judged
  let line, pOver, pMkt = null, bk = null;
  if (r.binary) {
    line = r.market === 'nba_20' ? 19.5 : r.market === 'nba_30' ? 29.5 : 0.5;
    pOver = r.prob;
    const o = STORE.tdBook[r.id]; if (o) pMkt = implied(o) / ONE_SIDED_HOLD;
  } else {
    bk = STORE.propBook[r.id];
    line = bk?.line ?? r.fair;
    const pr = probAtLine(r, line); pOver = pr.over / Math.max(1e-9, pr.over + pr.under);
    if (bk?.over && bk?.under) pMkt = devig(bk.over, bk.under);
  }
  const lineTxt = r.binary ? (r.market === 'anytime_td' ? 'to score a TD' : r.market === 'nhl_goal' ? 'to score a goal' : `${Math.ceil(line)}+ ${U}`) : `${fmtN(line)} ${U}`;
  const yesNo = r.binary ? ['YES', 'NO'] : ['OVER', 'UNDER'];
  const isTD = r.market === 'anytime_td' || r.market === 'nhl_goal';
  const hitTest = v => isTD ? v > 0 : v > line;
  const hitWord = isTD ? (r.market === 'anytime_td' ? 'scored a TD' : 'scored') : (r.market === 'nba_20' || r.market === 'nba_30') ? `scored ${Math.ceil(line)}+` : `went over ${fmtN(line)}`;

  // ================= TEAM MATCHUP =================
  const teamsAuto = Object.entries(REG.auto).filter(([k]) => k.startsWith(sport + ':')).map(([, v]) => v);
  const opp = REG.auto[teamKey(sport, oppId)], mine = REG.auto[teamKey(sport, teamId)];
  const N = teamsAuto.length;
  // opponent defense: raw points allowed + schedule-adjusted rating
  if (opp && N >= 10 && r.market !== 'nhl_saves') {
    const rawRank = [...teamsAuto].sort((a, b) => b.pa - a.pa).findIndex(t => t === opp) + 1;            // 1 = allows the most
    const adjRank = [...teamsAuto].sort((a, b) => b.defPts - a.defPts).findIndex(t => t === opp) + 1;
    const third = Math.ceil(N / 3);
    const lean = adjRank <= third ? 'over' : adjRank > N - third ? 'under' : null;
    fact('Opponent defense', `${esc(oppAbbr)} allow ${fmtN(opp.pa, d1)} ${TU}/g`, lean, `${ord(rawRank)}-most of ${N}${opp.adj ? ` · ${ord(adjRank)} after adjusting for schedule` : ''}`);
    if (lean === 'over') add(over, adjRank <= Math.ceil(N / 6) ? 3 : 2, `<b>Soft defense:</b> ${esc(oppAbbr)} allow ${fmtN(opp.pa, d1)} ${TU} a game, the ${ord(rawRank)}-most in the league${opp.adj ? `, and still ${ord(adjRank)}-worst after adjusting for who they've played` : ''}.`);
    if (lean === 'under') add(under, adjRank > N - Math.ceil(N / 6) ? 3 : 2, `<b>Tough defense:</b> ${esc(oppAbbr)} allow only ${fmtN(opp.pa, d1)} ${TU} a game (${ord(N - rawRank + 1)}-fewest)${opp.adj ? `, ${ord(N - adjRank + 1)}-best after adjusting for schedule` : ''}.`);
  }
  if (r.market === 'nhl_saves' && opp && N >= 10) {
    const rank = [...teamsAuto].sort((a, b) => b.pf - a.pf).findIndex(t => t === opp) + 1;
    const lean = rank <= 10 ? 'over' : rank > N - 10 ? 'under' : null;
    fact('Opponent offense', `${esc(oppAbbr)} score ${fmtN(opp.pf, 2)} goals/g`, lean, `${ord(rank)} of ${N}`);
    if (lean) add(lean === 'over' ? over : under, 2, lean === 'over' ? `${esc(oppAbbr)} have one of the better offenses (${fmtN(opp.pf, 2)} goals/g, ${ord(rank)}): more shots coming.` : `${esc(oppAbbr)} struggle to score (${fmtN(opp.pf, 2)} goals/g, ${ord(rank)}): fewer shots to face.`);
  }
  // opponent recent form on defense (last 5 vs season)
  const og = teamGames(sport, oppId);
  if (og.length >= 6 && r.market !== 'nhl_saves') {
    const l5 = avgOf(og.slice(0, 5).map(g => g.pa)), seas = avgOf(og.map(g => g.pa)), k = l5 / seas;
    const lean = k >= 1.05 ? 'over' : k <= 0.95 ? 'under' : null;
    fact(`${esc(oppAbbr)} defense, last 5`, `${fmtN(l5, d1)} allowed/g`, lean, `season ${fmtN(seas, d1)}`);
    if (lean === 'over') add(over, 2, `<b>Defense slipping:</b> ${esc(oppAbbr)} gave up ${fmtN(l5, d1)} a game over their last 5, up from ${fmtN(seas, d1)} on the season.`);
    if (lean === 'under') add(under, 2, `<b>Defense tightening:</b> ${esc(oppAbbr)} allowed only ${fmtN(l5, d1)} a game over their last 5 (season ${fmtN(seas, d1)}).`);
  }
  // opponent pace (how much total scoring their games have)
  const lgTot = REG.leagueTotal[sport];
  if (og.length >= 4 && lgTot) {
    const tot = avgOf(og.map(g => g.pf + g.pa)), k = tot / lgTot;
    const lean = k >= 1.03 ? 'over' : k <= 0.97 ? 'under' : null;
    fact(`${esc(oppAbbr)} game pace`, `${fmtN(tot, d1)} total ${TU}/game`, lean, `league ${fmtN(lgTot, d1)}`);
    if (lean && !['nhl_saves'].includes(r.market)) add(lean === 'over' ? over : under, 1, lean === 'over' ? `${esc(oppAbbr)} play fast/open games: ${fmtN(tot, d1)} total ${TU} on average vs a league norm of ${fmtN(lgTot, d1)}.` : `${esc(oppAbbr)} games are slow and low-scoring: ${fmtN(tot, d1)} total ${TU} on average (league ${fmtN(lgTot, d1)}).`);
  }
  // tonight's team total implied by the betting lines (or the model's projection)
  const teamAvg = mine?.pf ?? avgOf(teamGames(sport, teamId).map(g => g.pf));
  let teamImp = null, impliedSrc = '';
  teamImp = isHome ? sim.avgHome : sim.avgAway; impliedSrc = 'model projection';   // the model's own team total, never the betting lines
  if (teamImp && teamAvg) {
    const k = teamImp / teamAvg, lean = k >= 1.03 ? 'over' : k <= 0.97 ? 'under' : null;
    fact(`${esc(myAbbr)} expected ${TU} tonight`, `${fmtN(teamImp, d1)}`, lean, `season avg ${fmtN(teamAvg, d1)} · ${impliedSrc}`);
    if (lean) add(lean === 'over' ? over : under, 2, lean === 'over' ? `<b>Big scoring night expected:</b> the model projects ${esc(myAbbr)} at about ${fmtN(teamImp, d1)} ${TU} (${impliedSrc}), above their ${fmtN(teamAvg, d1)} average.` : `<b>Low team total:</b> ${esc(myAbbr)} expected around ${fmtN(teamImp, d1)} ${TU} (${impliedSrc}), below their ${fmtN(teamAvg, d1)} average.`);
  }
  // rest / back-to-backs (NBA, NHL)
  const start = new Date(ev.start).getTime();
  const restOf = games => { const g = games.find(x => new Date(x.date).getTime() < start - 3 * 3600e3); return g ? (start - new Date(g.date).getTime()) / 864e5 : null; };
  const myRest = restOf(teamGames(sport, teamId)), oppRest = restOf(og);
  if ((sport === 'NBA' || sport === 'NHL') && (myRest !== null || oppRest !== null)) {
    const txt = d => d === null ? '?' : d < 1.4 ? 'back-to-back' : `${Math.round(d - 1)} day${Math.round(d - 1) === 1 ? '' : 's'} rest`;
    const b2bMe = myRest !== null && myRest < 1.4, b2bOpp = oppRest !== null && oppRest < 1.4;
    fact('Rest', `${esc(myAbbr)}: ${txt(myRest)}`, b2bMe && !b2bOpp ? 'under' : b2bOpp && !b2bMe ? 'over' : null, `${esc(oppAbbr)}: ${txt(oppRest)}`);
    if (b2bMe) add(under, 2, `<b>Tired legs:</b> ${esc(myAbbr)} played last night (back-to-back). Shooting and minutes often dip, and stars sometimes rest.`);
    if (b2bOpp) add(over, 1, `${esc(oppAbbr)} are on a back-to-back: tired defenses give up more.`);
  }
  // game script from the MODEL's projected margin (not the betting spread)
  {
    const mySpread = +((isHome ? sim.avgAway - sim.avgHome : sim.avgHome - sim.avgAway).toFixed(1));   // negative = model favourite
    if (sport === 'NBA' && Math.abs(mySpread) >= 9.5) {
      if (/^B\d/.test(r.slot)) add(over, 1, `Model projects a blowout (${esc(myAbbr)} by ${fmtN(-mySpread)}): blowouts give bench players extra minutes.`);
      else add(under, 2, `<b>Blowout risk:</b> the model has ${esc(myAbbr)} ${mySpread < 0 ? 'winning' : 'losing'} by ${fmtN(Math.abs(mySpread))}. Starters can sit the whole 4th quarter if it gets out of hand.`);
    }
    if (sport === 'NFL' && Math.abs(mySpread) >= 6.5) {
      const fav = mySpread < 0;
      if (RUSHING.has(r.market) || (r.market === 'anytime_td' && /RB/.test(r.slot))) add(fav ? over : under, 2, fav ? `<b>Game script:</b> ${esc(myAbbr)} projected to win by ${fmtN(-mySpread)}, and teams protecting a lead run the ball more.` : `<b>Game script:</b> ${esc(myAbbr)} projected to lose by ${fmtN(mySpread)}, and trailing teams abandon the run.`);
      else if (PASSING.has(r.market)) add(fav ? under : over, 2, fav ? `<b>Game script:</b> ${esc(myAbbr)} projected to win by ${fmtN(-mySpread)}. With a lead they throw less late.` : `<b>Game script:</b> ${esc(myAbbr)} projected to lose by ${fmtN(mySpread)}. Playing from behind means more passes.`);
    }
  }

  // defense vs his position (NBA) / vs pass & run (NFL) / shots (NHL), from the opponent's recent box scores
  const mx = r.mx;
  if (sport === 'NBA' && mx?.pos && mx.posF) {
    const s = NBA_STATS[r.market] || (r.market === 'nba_pra' ? 'pts' : (r.market === 'nba_20' || r.market === 'nba_30') ? 'pts' : null);
    if (s && mx.posF[s]) {
      const f = mx.posF[s], posName = { G: 'guards', F: 'forwards', C: 'centers' }[mx.pos], lab = { pts: 'points', reb: 'rebounds', ast: 'assists', tpm: 'threes' }[s];
      const D = defenseProfile('NBA', oppId), raw = D?.raw?.[mx.pos]?.[s];
      const lean = f >= 1.05 ? 'over' : f <= 0.95 ? 'under' : null;
      fact(`${esc(oppAbbr)} vs ${posName}`, `${f >= 1 ? '+' : ''}${Math.round((f - 1) * 100)}% ${lab}`, lean, raw ? `${fmtN(raw.per36)} per 36 min allowed · league ${fmtN(raw.lg36)} · last ${mx.defN} games` : `last ${mx.defN} games`);
      if (lean === 'over') add(over, f >= 1.1 ? 3 : 2, `<b>Matchup by position:</b> ${esc(oppAbbr)} give ${posName} ${raw ? `${fmtN(raw.per36)} ${lab} per 36 minutes vs a league ${fmtN(raw.lg36)}` : `${Math.round((f - 1) * 100)}% more ${lab} than average`} over their last ${mx.defN} games.`);
      if (lean === 'under') add(under, f <= 0.9 ? 3 : 2, `<b>Matchup by position:</b> ${esc(oppAbbr)} hold ${posName} to ${raw ? `${fmtN(raw.per36)} ${lab} per 36 minutes vs a league ${fmtN(raw.lg36)}` : `${Math.round((1 - f) * 100)}% fewer ${lab} than average`} over their last ${mx.defN} games.`);
    }
  }
  if (sport === 'NBA' && mx?.min) {
    const d = mx.min - mx.minBase;
    fact('Projected minutes', `${fmtN(mx.min, 1)}`, d >= 2 ? 'over' : d <= -2 ? 'under' : null, `recent ${fmtN(mx.minBase, 1)} · season ${fmtN(mx.minSeason, 1)}${mx.notes?.length ? ' · ' + esc(mx.notes.slice(0, 2).join(', ')) : ''}`);
    if (d >= 2) add(over, d >= 4 ? 3 : 2, `<b>More minutes tonight:</b> projected ${fmtN(mx.min, 1)} vs his recent ${fmtN(mx.minBase, 1)} (${esc(mx.notes.join(', '))}).`);
    if (d <= -2) add(under, 2, `<b>Fewer minutes tonight:</b> projected ${fmtN(mx.min, 1)} vs his recent ${fmtN(mx.minBase, 1)} (${esc(mx.notes.join(', '))}).`);
  }
  if ((sport === 'NFL' || sport === 'NHL') && mx?.f && mx.defStat) {
    const nmap = { passYds: 'passing yards', cmp: 'completions', passAtt: 'pass attempts', passTD: 'passing TDs', rushYds: 'rushing yards', rushAtt: 'carries', rec: 'catches', recYds: 'receiving yards', sog: 'shots on goal', goals: 'goals', TDs: 'touchdowns' };
    const nm = nmap[mx.defStat] || mx.defStat, f = mx.f, lean = f >= 1.05 ? 'over' : f <= 0.95 ? 'under' : null;
    fact(`${esc(oppAbbr)} ${nm} allowed`, mx.raw ? `${fmtN(mx.raw.pg)}/game` : `${f >= 1 ? '+' : ''}${Math.round((f - 1) * 100)}%`, lean, mx.raw ? `league ${fmtN(mx.raw.lpg)} · last ${mx.defN} games` : `last ${mx.defN} games`);
    if (lean === 'over') add(over, f >= 1.12 ? 3 : 2, `<b>Weak spot:</b> ${esc(oppAbbr)} have allowed ${mx.raw ? `${fmtN(mx.raw.pg)} ${nm} a game vs a league ${fmtN(mx.raw.lpg)}` : `${Math.round((f - 1) * 100)}% more ${nm} than average`} over their last ${mx.defN}.`);
    if (lean === 'under') add(under, f <= 0.88 ? 3 : 2, `<b>Strength:</b> ${esc(oppAbbr)} have allowed only ${mx.raw ? `${fmtN(mx.raw.pg)} ${nm} a game vs a league ${fmtN(mx.raw.lpg)}` : `${Math.round((1 - f) * 100)}% fewer ${nm} than average`} over their last ${mx.defN}.`);
  }

  // ================= THE PLAYER =================
  if (r.binary) (r.prob >= 0.5 ? over : under).push({ w: 2, t: `Model gives him <b>${pct(r.prob)}</b> ${lineTxt} (fair odds ${fmtOdds(toAmerican(r.prob))}).` });
  else {
    const diff = r.mean - line, rel = diff / Math.max(1, line);
    if (Math.abs(rel) >= 0.04 || Math.abs(diff) >= 0.75) add(diff > 0 ? over : under, Math.abs(rel) >= 0.1 ? 3 : 2, `<b>Projection:</b> the model has him at <b>${fmtN(r.mean)}</b> ${U} against the ${fmtN(line)} line (${diff > 0 ? '+' : ''}${fmtN(diff)}).`);
    else notes.push(`Projection ${fmtN(r.mean)} is right on the line ${fmtN(line)}: close to a coin flip on the numbers.`);
  }
  const all = logAll(sport, r.playerId, r.market);
  if (all && all.length >= 3) {
    const xs = all.map(g => g.v), n = xs.length;
    const seasAvg = avgOf(xs), l5 = avgOf(xs.slice(0, 5)), l10 = avgOf(xs.slice(0, 10));
    const sHits = xs.filter(hitTest).length, l10x = xs.slice(0, 10), l10Hits = l10x.filter(hitTest).length;
    fact('His season', isTD ? `${sHits} of ${n} games` : `${fmtN(seasAvg)} ${U}/g`, isTD ? null : seasAvg > line * 1.04 ? 'over' : seasAvg < line * 0.96 ? 'under' : null, `${hitWord} in ${sHits} of ${n}`);
    if (!isTD) fact('Last 5 · last 10', `${fmtN(l5)} · ${fmtN(l10)}`, l5 > line * 1.05 ? 'over' : l5 < line * 0.95 ? 'under' : null, `line ${fmtN(line)}`);
    const rate = l10Hits / l10x.length;
    if (rate >= 0.6) add(over, rate >= 0.75 ? 3 : 2, `<b>Recent hit rate:</b> he ${hitWord} in <b>${l10Hits} of his last ${l10x.length}</b> (${pct(rate, 0)})${n > l10x.length ? `, ${sHits} of ${n} on the season` : ''}.`);
    else if (rate <= 0.4) add(under, rate <= 0.25 ? 3 : 2, `<b>Recent hit rate:</b> he ${hitWord} in only <b>${l10Hits} of his last ${l10x.length}</b> (${pct(rate, 0)})${n > l10x.length ? `, ${sHits} of ${n} on the season` : ''}.`);
    else notes.push(`Mixed recent results: ${hitWord} in ${l10Hits} of his last ${l10x.length}.`);
    if (!isTD && n >= 6) {
      const a3 = avgOf(xs.slice(0, 3));
      if (a3 > l10 * 1.12 && a3 > line) add(over, 2, `<b>Hot:</b> ${fmtN(a3)} ${U} a game over his last 3, vs ${fmtN(l10)} over his last ${l10x.length}.`);
      else if (a3 < l10 * 0.88 && a3 < line) add(under, 2, `<b>Cold:</b> ${fmtN(a3)} ${U} a game over his last 3, vs ${fmtN(l10)} over his last ${l10x.length}.`);
      if (seasAvg > line * 1.06 && n >= 8) add(over, 1, `Season average ${fmtN(seasAvg)} ${U} is above the line.`);
      else if (seasAvg < line * 0.94 && n >= 8) add(under, 1, `Season average ${fmtN(seasAvg)} ${U} is below the line.`);
    }
    let streak = 0; const first = hitTest(xs[0]); for (const v of xs) { if (hitTest(v) === first) streak++; else break; }
    if (streak >= 3 && !isTD) add(first ? over : under, 1, `${first ? 'Over' : 'Under'} ${fmtN(line)} in ${streak} straight games.`);
    // home / away split
    const hm = all.filter(g => g.home === true), aw = all.filter(g => g.home === false);
    if (hm.length >= 3 && aw.length >= 3 && !isTD) {
      const ah = avgOf(hm.map(g => g.v)), aa = avgOf(aw.map(g => g.v)), tonight = isHome ? ah : aa, other = isHome ? aa : ah;
      fact('Home / away', `home ${fmtN(ah)} · away ${fmtN(aa)}`, tonight > line * 1.05 && tonight > other ? 'over' : tonight < line * 0.95 && tonight < other ? 'under' : null, `tonight: ${isHome ? 'home' : 'away'}`);
      if (tonight > other * 1.1 && tonight > line) add(over, 1, `Plays better ${isHome ? 'at home' : 'on the road'}: ${fmtN(tonight)} ${U} a game there vs ${fmtN(other)}${isHome ? ' away' : ' at home'}. Tonight he's ${isHome ? 'home' : 'away'}.`);
      else if (tonight < other * 0.9 && tonight < line) add(under, 1, `Weaker ${isHome ? 'at home' : 'on the road'}: ${fmtN(tonight)} ${U} a game there vs ${fmtN(other)}. Tonight he's ${isHome ? 'home' : 'away'}.`);
    }
    // vs this opponent
    const vs = all.filter(g => (g.oppId && String(g.oppId) === String(oppId)) || (!g.oppId && g.opp === oppAbbr));
    if (vs.length) {
      const av = avgOf(vs.map(g => g.v));
      fact(`vs ${esc(oppAbbr)} this season`, vs.map(g => fmtN(g.v)).join(', '), isTD ? null : av > line ? 'over' : av < line ? 'under' : null, `${vs.length} game${vs.length > 1 ? 's' : ''}`);
      if (!isTD) add(av > line ? over : under, 1, `<b>Already faced ${esc(oppAbbr)}:</b> ${vs.map(g => fmtN(g.v)).join(', ')} ${U} (${av > line ? 'over' : 'under'} this line).`);
    }
    // minutes trend (NBA)
    const mins = all.map(g => g.min).filter(m => m !== null);
    if (sport === 'NBA' && mins.length >= 6) {
      const m5 = avgOf(mins.slice(0, 5)), mS = avgOf(mins);
      fact('Minutes', `last 5: ${fmtN(m5, 1)}`, m5 >= mS + 2.5 ? 'over' : m5 <= mS - 2.5 ? 'under' : null, `season ${fmtN(mS, 1)}`);
      if (m5 >= mS + 2.5) add(over, 2, `<b>Bigger role:</b> ${fmtN(m5, 1)} minutes a game over his last 5, up from ${fmtN(mS, 1)}.`);
      else if (m5 <= mS - 2.5) add(under, 2, `<b>Smaller role:</b> ${fmtN(m5, 1)} minutes a game over his last 5, down from ${fmtN(mS, 1)}.`);
    }
    const hi = Math.max(...l10x), lo = Math.min(...l10x);
    if (!r.binary && hi - lo > Math.max(4, line * 0.6)) notes.push(`Big swings game to game (last ${l10x.length}: low ${fmtN(lo)}, high ${fmtN(hi)}), so even a good edge loses often.`);
  } else if (/box/.test(r.basis || '')) notes.push('Full game log not loaded: his form comes from his last 3 box scores only.');
  else if (!r.basis || r.basis === 'role') notes.push('No game log loaded yet: this projection is a generic estimate for his role, so treat these reasons as weaker.');
  // injuries
  const mineInj = teamInjuryImpact(sport, teamId), theirs = teamInjuryImpact(sport, oppId);
  const mates = mineInj.list.filter(x => normName(x.name) !== normName(r.name) && x.off >= (sport === 'NHL' ? 0.05 : 1));
  const dmiss = theirs.list.filter(x => x.def >= (sport === 'NHL' ? 0.08 : 0.4));
  if (mates.length || dmiss.length) fact('Injuries', mates.length ? `${esc(myAbbr)} missing ${mates.length}` : `${esc(myAbbr)} healthy`, mates.length || dmiss.length ? 'over' : null, dmiss.length ? `${esc(oppAbbr)} missing ${dmiss.length} defender${dmiss.length > 1 ? 's' : ''}` : '');
  if (mates.length) add(over, mates.reduce((a, x) => a + x.off, 0) >= (sport === 'NHL' ? 0.15 : 4) ? 3 : 2, `<b>More usage:</b> teammates out or doubtful: ${mates.slice(0, 3).map(x => `${esc(x.name)} (${x.status === 'questionable' ? 'Q' : 'Out'})`).join(', ')}. Their shots, touches or targets go to the rest.`);
  if (dmiss.length) add(over, 1, `${esc(oppAbbr)} are missing defenders: ${dmiss.slice(0, 3).map(x => esc(x.name)).join(', ')}.`);
  if (r.status === 'questionable') add(under, 2, 'He is listed <b>questionable</b>: he could play limited minutes. (If he sits, books usually void the bet.)');
  // weather (NFL outdoors)
  const Wx = weatherEffect(ev);
  if (Wx && (PASSING.has(r.market) || RUSHING.has(r.market) || r.market === 'anytime_td')) {
    const f = PASSING.has(r.market) ? Wx.pass : RUSHING.has(r.market) ? Wx.rush : 1;
    fact('Weather', `${Wx.w.temp != null ? Math.round(Wx.w.temp) + '°F' : ''} ${esc(Wx.w.cond || '')}`, f < 0.98 ? 'under' : f > 1.01 ? 'over' : null, `${Wx.wind ? `gusts ${Math.round(Wx.wind)} mph` : 'calm'}${Wx.w.precip ? ` · precip ${Wx.w.precip}%` : ''}`);
    if (f < 0.98) add(under, f <= 0.92 ? 3 : 2, `<b>Weather:</b> ${esc(Wx.why.join(', '))}. Bad weather cuts passing; the projection is lowered ${Math.round((1 - f) * 100)}%.`);
    if (f > 1.01) add(over, 1, `<b>Weather:</b> ${esc(Wx.why.join(', '))}. Teams lean on the run in bad conditions.`);
  }
  // referees (NBA): crews that call more fouls → more free throws → more points
  const PG = REG.pregame[`${sport}:${ev.eventId}`];
  if (sport === 'NBA' && PG?.refs?.length && /nba_pts|nba_pra|nba_20|nba_30/.test(r.market)) {
    const T = refTendency('NBA', PG.refs);
    if (T && !T.thin) {
      const lean = T.tot >= 4 && T.fta >= 2 ? 'over' : T.tot <= -4 && T.fta <= -2 ? 'under' : null;
      fact('Referees', `${signed(T.tot)} pts · ${signed(T.fta)} FTs`, lean, `vs average · ${T.n} of their games · ${esc(PG.refs.slice(0, 2).join(', '))}`);
      if (lean) add(lean === 'over' ? over : under, 1, `<b>Referees:</b> tonight's crew (${esc(PG.refs.join(', '))}) has averaged ${signed(T.tot)} total points and ${signed(T.fta)} free throws vs normal in ${T.n} games.`);
    }
  }
  if (sport === 'NBA' && PG?.starters?.[String(teamId)]) {
    const starting = PG.starters[String(teamId)].includes(String(r.playerId));
    fact('Starting lineup', starting ? 'Confirmed starter' : 'Not starting', starting ? null : 'under', 'official lineup posted');
    if (!starting && (r.mx?.minBase ?? 0) >= 26) add(under, 3, '<b>Benched:</b> he usually starts but is not in tonight\'s official starting five. Fewer minutes likely.');
  }

  // line movement since the app first saw this prop
  const mv = r.binary ? priceMove(r.id) : propMove(r.id);
  if (mv && mv.toward) {
    const towardTxt = mv.toward === 'over' ? (r.binary ? 'yes' : 'over') : (r.binary ? 'no' : 'under');
    const desc = r.binary ? `${fmtOdds(mv.open)} → ${fmtOdds(mv.now)}` : mv.dLine ? `${mv.open.line} → ${mv.now.line}` : `${fmtOdds(mv.open.over)}/${fmtOdds(mv.open.under)} → ${fmtOdds(mv.now.over)}/${fmtOdds(mv.now.under)}`;
    fact('Line movement (market, not in model)', desc, null, `since ${hhmm(mv.t0)} · money on the ${towardTxt}`);
    notes.push(`Market info only (not used in the model %): money has come in on the ${towardTxt} since ${hhmm(mv.t0)}.`);
  }
  // the market
  if (pMkt !== null) {
    const gap = pOver - pMkt;
    if (!r.binary && bk?.over && bk?.under) {
      fact('Book price (market, not in model)', `O ${fmtN(line)} ${fmtOdds(bk.over)} · U ${fmtOdds(bk.under)}`, null, `no-vig over ${pct(pMkt, 0)}${bk.nBooks ? ` · ${bk.nBooks} books` : ''}`);
    }
    notes.unshift(`Model ${pct(pOver)} ${yesNo[0].toLowerCase()} vs market ${pct(pMkt)}: ${Math.abs(gap) < 0.03 ? 'basically agrees with the books' : `the model is ${gap > 0 ? 'higher' : 'lower'} by ${pct(Math.abs(gap))}`}.`);
  }
  const score = l => l.reduce((a, x) => a + x.w, 0);
  const so = score(over), su = score(under);
  const lean = pOver >= 0.55 && so >= su ? yesNo[0] : pOver <= 0.45 && su >= so ? yesNo[1] : null;
  const top = l => [...l].sort((a, b) => b.w - a.w).slice(0, 2).map(x => x.t.replace(/<[^>]+>/g, '').replace(/^[^:]{2,40}:\s*/, '').split(/\.\s/)[0].replace(/\.$/, ''));
  const bottom = lean === yesNo[0] ? `Leans ${yesNo[0]} mainly because ${top(over).join('; and ')}.`
    : lean === yesNo[1] ? `Leans ${yesNo[1]} mainly because ${top(under).join('; and ')}.`
    : `No strong lean: the reasons on each side roughly cancel out (${so} vs ${su} points of evidence).`;
  return { r, lineTxt, pOver, pMkt, over, under, notes, lean, yesNo, facts, bottom, so, su };
}
function whyHtml(id) {
  const x = explainProp(id);
  if (!x) return '<div class="xs muted">No explanation available for this row.</div>';
  const r = x.r, hit = findPropRow(id), ev = hit?.sim?.ev, oppAbbr = ev ? (r.team === ev.awayAbbr ? ev.homeAbbr : ev.awayAbbr) : '';
  const [Y, N] = x.yesNo, leanY = x.lean === Y, pLean = x.lean ? (leanY ? x.pOver : 1 - x.pOver) : Math.max(x.pOver, 1 - x.pOver);
  const list = (l, cls) => l.length ? `<ul class="why-list">${[...l].sort((a, b) => b.w - a.w).map(i => `<li class="${cls}"><span class="why-w" title="how much this matters">${'●'.repeat(i.w)}${'○'.repeat(Math.max(0, 3 - i.w))}</span>${i.t}</li>`).join('')}</ul>` : '<div class="xs muted">Nothing in the data points this way.</div>';
  const tiles = x.facts.length ? `<div class="mu-grid">${x.facts.map(f => `<div class="mu-tile ${f.lean === 'over' ? 'mu-over' : f.lean === 'under' ? 'mu-under' : ''}">
      <div class="mu-lab">${f.label}${f.lean ? ` <span class="mu-tag">${f.lean === 'over' ? (Y === 'YES' ? '↑ yes' : '↑ over') : (N === 'NO' ? '↓ no' : '↓ under')}</span>` : ''}</div>
      <div class="mu-val">${f.value}</div>${f.sub ? `<div class="mu-sub">${f.sub}</div>` : ''}</div>`).join('')}</div>` : '';
  // ---- key numbers (model first; the books are shown beside it for comparison only)
  let pe = null; try { if (!r.binary) pe = propEval(r); } catch {}
  const line = r.binary ? null : pe?.line ?? r.fair, bk = pe?.bk;
  const bF = bk?.over && bk?.under ? devig(bk.over, bk.under) : null;
  const kp = [];
  if (!r.binary) { kp.push(['Projection', `<b class="mono">${r.mean.toFixed(1)}</b>`, esc(r.basis || 'model')], ['Line', `<b class="mono">${line}</b>`, bk?.line != null ? (bk.auto ? `Vegas · ${bk.nBooks || ''} books` : 'yours') : 'model fair line'], ['Model fair line', `<b class="mono">${r.fair.toFixed(1)}</b>`, `${r.mean >= line ? '+' : ''}${(r.mean - line).toFixed(1)} vs line`]); }
  kp.push([`Model ${Y.toLowerCase()} / ${N.toLowerCase()}`, `<b class="mono">${pct(x.pOver, 0)} / ${pct(1 - x.pOver, 0)}</b>`, r.binary ? '' : `fair ${fmtOdds(toAmerican(x.pOver))} / ${fmtOdds(toAmerican(1 - x.pOver))}`]);
  const pBooks = bF ?? x.pMkt;
  if (pBooks != null) kp.push(['Books (no-vig)', `<b class="mono">${pct(pBooks, 0)} / ${pct(1 - pBooks, 0)}</b>`, `${Math.round(Math.abs(x.pOver - pBooks) * 100)} pts ${x.pOver > pBooks ? 'higher' : 'lower'} than books`]);
  if (bk?.over || bk?.under) { const evO = pe.evO, evU = pe.evU, sO = evO ?? -9, sU = evU ?? -9, bs = sO >= sU ? ['O', evO, bk.over, bk.overBook] : ['U', evU, bk.under, bk.underBook];
    kp.push(['Best price', `<b class="mono">${bs[0] === 'O' ? 'O' : 'U'} ${fmtOdds(bs[2])}</b>`, `${esc(bs[3] || 'book')} · EV <span class="${bs[1] > 0 ? 'green' : 'rose'}">${bs[1] > 0 ? '+' : ''}${(bs[1] * 100).toFixed(1)}%</span>`]); }
  const keyHtml = `<div class="why-keys">${kp.map(([l, v, s]) => `<div class="why-k"><div class="why-kl">${l}</div><div class="why-kv">${v}</div>${s ? `<div class="why-ks">${s}</div>` : ''}</div>`).join('')}</div>`;
  // ---- model chance at nearby lines (model only)
  let ladder = '';
  if (!r.binary && line != null) {
    const step = Math.abs(line) >= 15 ? 2 : 1, ls = [-2, -1, 0, 1, 2].map(k => line + k * step).filter(v => v > 0);
    ladder = `<div class="why-sec"><div class="why-h">📏 Model chance at nearby lines</div><div class="why-ladder">${ls.map(l => { const q = probAtLine(r, l), d = Math.max(1e-9, q.over + q.under), o = q.over / d;
      return `<div class="why-rung ${l === line ? 'cur' : ''}"><div class="why-rl">${l === line ? 'this line' : ''} <b class="mono">${l}</b></div><div class="why-rb"><i style="width:${(o * 100).toFixed(0)}%"></i></div><div class="why-rp mono"><span class="green">O ${pct(o, 0)}</span> <span class="rose">U ${pct(1 - o, 0)}</span></div></div>`; }).join('')}</div></div>`;
  }
  // ---- recent form from his game logs
  let form = '', splits = '';
  try {
    const logs = logAll(ev?.sport || APP.sport, r.playerId, r.market), cut = r.binary ? (r.market === 'nba_20' ? 19.5 : r.market === 'nba_30' ? 29.5 : 0.5) : line;
    if (logs?.length && cut != null) {
      const avg = a => a.length ? a.reduce((s, g) => s + g.v, 0) / a.length : null, hr = a => { const w = a.filter(g => g.v !== cut); return w.length ? `${w.filter(g => g.v > cut).length}/${w.length}` : '—'; };
      const l5 = logs.slice(0, 5), l10 = logs.slice(0, 10), hm = logs.filter(g => g.home), aw = logs.filter(g => g.home === false), vs = logs.filter(g => oppAbbr && (g.opp === oppAbbr || String(g.oppId) === String(r.team === ev?.awayAbbr ? ev?.homeTeamId : ev?.awayTeamId)));
      const f1 = v => v == null ? '—' : v.toFixed(1), mx = Math.max(cut, ...l10.map(g => g.v), 1) * 1.18;
      const bars = [...l10].reverse().map(g => `<div class="why-bar ${g.v > cut ? 'w' : g.v === cut ? 'p' : 'l'}" title="${esc(g.date ? new Date(g.date).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '')} ${g.home ? 'vs' : '@'} ${esc(g.opp || '')}: ${g.v}${g.min != null ? ` · ${Math.round(g.min)} min` : ''}"><i style="height:${Math.max(3, g.v / mx * 100).toFixed(0)}%"><span>${g.v}</span></i><em>${esc((g.opp || '').slice(0, 4))}</em></div>`).join('');
      const st = [['Last 5', f1(avg(l5)), `${Y === 'YES' ? 'yes' : 'over'} ${hr(l5)}`], ['Last 10', f1(avg(l10)), `${Y === 'YES' ? 'yes' : 'over'} ${hr(l10)}`], ['Season', f1(avg(logs)), `${hr(logs)} · ${logs.length} gp`], ['Home', f1(avg(hm)), hm.length ? hr(hm) : '—'], ['Away', f1(avg(aw)), aw.length ? hr(aw) : '—']];
      if (vs.length) st.push([`vs ${esc(oppAbbr)}`, f1(avg(vs)), `${hr(vs)} · ${vs.length} gp`]);
      const mins = l5.filter(g => g.min != null); if (mins.length) st.push(['Minutes L5', (mins.reduce((s, g) => s + g.min, 0) / mins.length).toFixed(1), `season ${(logs.filter(g => g.min != null).reduce((s, g, _, a) => s + g.min / a.length, 0)).toFixed(1)}`]);
      form = `<div class="why-sec"><div class="why-h">📈 Recent form <span class="muted">${r.market === 'anytime_td' ? 'TD scored = green' : `vs ${cut}`} · last ${l10.length} games, oldest → newest</span></div>
        <div class="why-chart"><div class="why-cut" style="bottom:${(cut / mx * 100).toFixed(0)}%"><span>${cut}</span></div>${bars}</div>
        <div class="why-stats">${st.map(([l, v, s]) => `<div><span>${l}</span><b class="mono">${v}</b><em>${s}</em></div>`).join('')}</div></div>`;
      try { splits = splitsHtml(r, ev, logs, cut, Y); } catch {}
    }
  } catch {}
  const tot = Math.max(1, x.so + x.su);
  return `<div class="why-box why2">
    <div class="why-top"><div><div class="why-name">${esc(r.name)} <span class="muted">· ${esc(r.team)}${oppAbbr ? ` vs ${esc(oppAbbr)}` : ''}</span></div><div class="xs muted">${esc(r.label)} · ${esc(x.lineTxt)}</div></div>
      <div class="why-verdict ${r.market === 'anytime_td' ? (x.pOver >= 0.35 ? 'y' : '') : x.lean ? (leanY ? 'y' : 'n') : ''}">${r.market === 'anytime_td' ? `Model: <b>${pct(x.pOver, 0)}</b> to score (fair ${fmtOdds(toAmerican(x.pOver))})` : x.lean ? `Model leans <b>${x.lean}</b> ${pct(pLean, 0)}` : 'No strong lean'}</div></div>
    ${keyHtml}
    ${form}${splits}${ladder}
    ${(() => { try { return defStyleHtml(r, ev); } catch { return ''; } })()}
    ${tiles ? `<div class="why-sec"><div class="why-h">🛡️ Matchup breakdown</div>${tiles}</div>` : ''}
    <div class="why-sec"><div class="why-h">⚖️ Reasons <span class="muted">${Y.toLowerCase()} ${x.so} pts vs ${N.toLowerCase()} ${x.su} pts</span></div>
      <div class="why-tug"><i style="width:${(x.so / tot * 100).toFixed(0)}%"></i><i style="width:${(x.su / tot * 100).toFixed(0)}%"></i></div>
      <div class="why-grid"><div class="why-col pro"><div class="xs b green">Why it could go ${Y}</div>${list(x.over, 'pro')}</div><div class="why-col con"><div class="xs b rose">Why it could go ${N}</div>${list(x.under, 'con')}</div></div></div>
    <div class="why-bottom xs"><b>Bottom line:</b> ${x.bottom}</div>
    <details class="why-notes"><summary>Notes &amp; how to read this</summary>${x.notes.length ? `<div>${x.notes.map(n => `• ${n}`).join('<br>')}</div>` : ''}<div>● = how much a reason matters (●●● strong, ● minor). Green tiles push toward the ${Y.toLowerCase()}, red toward the ${N.toLowerCase()}. Defense by position comes from the opponent's recent box scores (NBA: guards / forwards / centers per minute; NFL: passing vs rushing). It can't see minutes limits, coaching decisions or weather.</div><div>Books' numbers are shown for comparison only; they never feed the model's %.</div></details>
  </div>`;
}

// ---- Splits (Why panel): his own games cut different ways, with tonight's situation marked. All from free ESPN game logs,
// the model's team ratings and the free scheme data. Teammates' logs (for "without X") are fetched from ESPN when needed.
const SPL = { tried: new Set() };
const splDay = d => String(d || '').slice(0, 10);
function splOutMates(sport, teamId, pid) {
  const mates = teamRoster(sport, teamId).filter(m => String(m.playerId) !== String(pid) && ['out', 'inactive', 'doubtful'].includes(effStatus(m)));
  if (sport === 'NFL') return mates.filter(m => /^(QB|RB|FB|WR|TE)$/.test(m.posAbbr || m.group || ''));
  return mates;
}
// fetch game logs for teammates who are out tonight (free ESPN), then repaint open Why panels
function splWantLogs(sport, mates) {
  const want = mates.filter(m => !REG.logs[`${sport}:${m.playerId}`] && !SPL.tried.has(`${sport}:${m.playerId}`)).slice(0, 4);
  if (!want.length) return;
  want.forEach(m => SPL.tried.add(`${sport}:${m.playerId}`));
  Promise.all(want.map(m => fetchGamelog(sport, m.playerId).catch(() => { REG.logs[`${sport}:${m.playerId}`] = { t: Date.now(), games: [] }; })))
    .then(() => { if (APP.view === 'props' && APP.whyOpen?.size) renderPropFinder(); });
}
function splitsHtml(r, ev, logs, cut, Y) {
  const sport = ev?.sport || APP.sport;
  if (!logs?.length || logs.length < 4 || cut == null || !ev) return '';
  const side = r.team === ev.awayAbbr ? 'away' : 'home', teamId = side === 'away' ? ev.awayTeamId : ev.homeTeamId;
  const oppId = String(side === 'away' ? ev.homeTeamId : ev.awayTeamId), oppAb = side === 'away' ? ev.homeAbbr : ev.awayAbbr;
  const rows = [], over = Y === 'YES' ? 'yes' : 'over';
  const add = (label, G, tonight, sub) => { if (G.length < 2) return; const w = G.filter(g => g.v !== cut), h = w.filter(g => g.v > cut).length;
    rows.push({ label, sub, n: G.length, avg: G.reduce((a, g) => a + g.v, 0) / G.length, hit: w.length ? h / w.length : null, hs: `${h}/${w.length}`, tonight }); };
  const seasonAvg = logs.reduce((a, g) => a + g.v, 0) / logs.length;
  // 1) without teammates who are out tonight
  const mates = splOutMates(sport, teamId, r.playerId); splWantLogs(sport, mates);
  const played = m => { const lg = REG.logs[`${sport}:${m.playerId}`]; if (!lg?.games?.length) return null;
    const ds = lg.games.filter(g => sport !== 'NBA' || (statFrom(g.names, g.stats, ['minutes']) ?? 1) > 0).map(g => ({ d: splDay(g.date), min: sport === 'NBA' ? statFrom(g.names, g.stats, ['minutes']) : null }));
    return ds.length >= 3 ? ds : null; };
  const mateRows = mates.map(m => ({ m, ds: played(m) })).filter(x => x.ds)
    .map(x => ({ ...x, vol: sport === 'NBA' ? x.ds.reduce((a, g) => a + (g.min || 0), 0) / x.ds.length : x.ds.length })).filter(x => sport !== 'NBA' || x.vol >= 15)
    .sort((a, b) => b.vol - a.vol).slice(0, 2);
  for (const { m, ds } of mateRows) {
    const set = new Set(ds.map(g => g.d)), first = ds.map(g => g.d).sort()[0];
    const wo = logs.filter(g => splDay(g.date) >= first && !set.has(splDay(g.date))), wi = logs.filter(g => set.has(splDay(g.date)));
    if (wo.length >= 1) { add(`Without ${esc(m.playerName)}`, wo, true, `${esc(effStatus(m))} tonight`); if (wo.length >= 2) add(`With ${esc(m.playerName)}`, wi, false, ''); }
  }
  // 2) vs tough / average / soft defenses (the model's opponent-adjusted defensive ratings)
  const defs = Object.entries(REG.auto).filter(([k]) => k.startsWith(sport + ':')).map(([k, v]) => [k.slice(sport.length + 1), v.r?.d1]).filter(x => Number.isFinite(x[1])).sort((a, b) => b[1] - a[1]);
  if (defs.length >= 6) {
    const third = Math.ceil(defs.length / 3), tier = id => { const i = defs.findIndex(x => String(x[0]) === String(id)); return i < 0 ? null : i < third ? 0 : i >= defs.length - third ? 2 : 1; };
    const tt = tier(oppId), names = ['vs top-third defenses', 'vs middle defenses', 'vs bottom-third defenses'];
    [0, 1, 2].forEach(k => add(names[k], logs.filter(g => tier(g.oppId) === k), tt === k, tt === k ? `${esc(oppAb)} rank ${defs.findIndex(x => String(x[0]) === oppId) + 1} of ${defs.length}` : ''));
  }
  // 3) NBA: vs fast / slow teams (pace) · NFL: vs blitz-heavy / light-blitz defenses
  if (sport === 'NBA') {
    const S = schemeGet('NBA')?.cur, pace = ab => S?.teams?.[NBA_PBP_ABBR[ab] || ab]?.Pace, L = S?.league?.Pace;
    if (L && pace(oppAb) != null) { const fast = ab => { const p = pace(ab); return p == null ? null : p >= L; }, t = fast(oppAb);
      add('vs faster-than-average teams', logs.filter(g => fast(g.opp) === true), t === true, t === true ? `${esc(oppAb)} pace ${pace(oppAb).toFixed(1)}` : '');
      add('vs slower-than-average teams', logs.filter(g => fast(g.opp) === false), t === false, t === false ? `${esc(oppAb)} pace ${pace(oppAb).toFixed(1)}` : ''); }
  } else if (sport === 'NFL') {
    const F = schemeGet('NFL')?.cur, bl = ab => F?.teams?.[ab]?.blitz, L = F?.league?.blitz;
    if (L && bl(oppAb) != null) { const heavy = ab => { const b = bl(ab); return b == null ? null : b >= L; }, t = heavy(oppAb);
      add('vs blitz-heavy defenses', logs.filter(g => heavy(g.opp) === true), t === true, t === true ? `${esc(oppAb)} blitz ${pct(bl(oppAb), 0)}` : '');
      add('vs light-blitz defenses', logs.filter(g => heavy(g.opp) === false), t === false, t === false ? `${esc(oppAb)} blitz ${pct(bl(oppAb), 0)}` : ''); }
  }
  // 4) NBA rest: second night of a back-to-back vs 1 day vs 2+ days
  if (sport === 'NBA') {
    const byDate = [...logs].sort((a, b) => new Date(a.date) - new Date(b.date)), rest = new Map();
    byDate.forEach((g, i) => { if (i) rest.set(g, Math.round((new Date(g.date) - new Date(byDate[i - 1].date)) / 864e5) - 1); });
    const last = byDate[byDate.length - 1], tn = ev.start && last ? Math.round((new Date(ev.start) - new Date(last.date)) / 864e5) - 1 : null;
    const b = d => d == null ? null : d <= 0 ? 0 : d === 1 ? 1 : 2;
    [['Back-to-back (no rest)', 0], ['1 day of rest', 1], ['2+ days of rest', 2]].forEach(([l, k]) => add(l, logs.filter(g => b(rest.get(g)) === k), b(tn) === k, ''));
  }
  // 5) game result
  add('In his team\'s wins', logs.filter(g => /^W/i.test(g.res || '')), false, ''); add('In losses', logs.filter(g => /^L/i.test(g.res || '')), false, '');
  if (!rows.length) return '';
  const f1 = v => r.market === 'anytime_td' ? pct(v, 0) : v.toFixed(1);
  const tonight = rows.filter(x => x.tonight);
  const fits = tonight.length ? `<div class="xs spl-sum"><b>Tonight's situation:</b> ${tonight.map(x => `${x.label} → ${f1(x.avg)} avg, ${over} ${x.hs}${x.n < 4 ? ' <span class="muted">(small sample)</span>' : ''}`).join(' · ')}</div>` : '';
  return `<div class="why-sec"><div class="why-h">🔀 Splits <span class="muted">${r.market === 'anytime_td' ? 'TD rate' : `vs ${cut}`} · season ${f1(seasonAvg)} avg in ${logs.length} games</span></div>
    <div class="spl">${rows.map(x => `<div class="spl-r ${x.tonight ? 'on' : ''}"><div class="spl-l">${x.label}${x.tonight ? ' <span class="spl-tag">TONIGHT</span>' : ''}${x.sub ? `<em>${x.sub}</em>` : ''}</div>
      <div class="spl-n mono">${x.n} gp</div><div class="spl-a mono ${x.avg > seasonAvg * 1.05 ? 'green' : x.avg < seasonAvg * 0.95 ? 'rose' : ''}">${f1(x.avg)}</div>
      <div class="spl-h"><div class="spl-bar"><i style="width:${x.hit == null ? 0 : (x.hit * 100).toFixed(0)}%"></i></div><span class="mono">${x.hs}</span></div></div>`).join('')}</div>
    ${fits}<div class="xs muted">Green/red avg = 5%+ above/below his season. Defense tiers are the model's opponent-adjusted ratings; "without" counts this season's games the teammate missed after his first game. Small samples swing a lot.</div></div>`;
}

// ---- Defense style (Why panel): how a team defends, read from its recent box scores (shot locations from play-by-play,
// opponents' attempts / free throws / turnovers, its own steals & blocks), compared with the league. Not a scouting report.
const DSTYLE_MEMO = new Map();
function nbaDefStyle(teamId) {
  const key = `${teamId}:${BOX.ver}`; if (DSTYLE_MEMO.has(key)) return DSTYLE_MEMO.get(key);
  const c = boxCache(), lg = [], mine = [];
  for (const [k, b] of Object.entries(c)) {
    if (!k.startsWith('NBA:') || !b.pl?.length || b.teams?.length !== 2) continue;
    for (const D of b.teams) {
      const O = b.teams.find(t => t.id !== D.id), off = b.pl.filter(l => l[2] === O.id), dff = b.pl.filter(l => l[2] === D.id);
      if (off.length < 5 || dff.length < 5) continue;
      const S = (a, i) => a.reduce((x, l) => x + (+l[i] || 0), 0), fga = S(off, 12); if (!(fga > 40)) continue;
      const fta = S(off, 13), to = S(off, 15), z = b.zn?.[O.id], zt = z ? z.reduce((a, v) => a + v, 0) : 0;
      const g = { date: b.date, poss: fga + 0.44 * fta + to, pts: O.score || S(off, 5), fga, fta, tpa: S(off, 14), tpm: S(off, 8), to, reb: S(off, 6), ast: S(off, 7), blk: S(dff, 9), stl: S(dff, 10), z: zt >= 40 ? z.map(v => v / zt) : null };
      lg.push(g); if (D.id === String(teamId)) mine.push(g);
    }
  }
  mine.sort((a, b) => new Date(b.date) - new Date(a.date)); const my = mine.slice(0, 10);
  const M = G => { const t = k => G.reduce((a, g) => a + g[k], 0), zs = G.filter(g => g.z), za = i => zs.length >= 2 ? zs.reduce((a, g) => a + g.z[i], 0) / zs.length : null;
    return { n: G.length, pace: t('poss') / G.length, drtg: t('pts') / t('poss') * 100, tpaR: t('tpa') / t('fga'), tpP: t('tpm') / Math.max(1, t('tpa')), ftR: t('fta') / t('fga'), tov: t('to') / t('poss'), blk: t('blk') / G.length, stl: t('stl') / G.length, reb: t('reb') / G.length, ast: t('ast') / G.length, rim: za(0), mid: za(2), c3: za(3) }; };
  let out = null;
  if (my.length >= 2 && lg.length >= 8) {
    const a = M(my), L = M(lg), w = my.length / (my.length + 3), v = {};
    for (const k of Object.keys(L)) if (k !== 'n') v[k] = a[k] == null || L[k] == null ? null : L[k] + (a[k] - L[k]) * w;   // shrunk toward the league by sample size
    out = { n: my.length, v, L, d: Object.fromEntries(Object.keys(v).map(k => [k, v[k] == null || !L[k] ? null : v[k] / L[k] - 1])) };
  }
  DSTYLE_MEMO.set(key, out); return out;
}
function nbaPlayerStyle(pid) {
  const c = boxCache(), G = [];
  for (const [k, b] of Object.entries(c)) { if (!k.startsWith('NBA:') || !b.pl) continue; const l = b.pl.find(x => x[0] === String(pid)); if (l && l[4] > 0) G.push([b.date, l]); }
  G.sort((a, b) => new Date(b[0]) - new Date(a[0])); const L = G.slice(0, 10).map(x => x[1]); if (L.length < 2) return null;
  const S = i => L.reduce((a, l) => a + (+l[i] || 0), 0), min = S(4); if (min < 40) return null;
  const p36 = i => S(i) / min * 36, fga = S(12);
  return { n: L.length, mpg: min / L.length, pts36: p36(5), reb36: p36(6), ast36: p36(7), to36: p36(15), tpaG: S(14) / L.length, tpaR: fga ? S(14) / fga : 0, ftR: fga ? S(13) / fga : 0, fgaG: fga / L.length };
}
// ---- free scheme data: /api/scheme (built daily on the server from pbpstats.com + nflverse) and the shipped NFL coverage
// file data/nfl-cover-<season>.json. Kept in this browser for 12 h. No Odds API.
const SCH = { d: {}, p: {}, fail: {} }, SCH_KEY = 'apexquant.scheme';
const nflSeasonGuess = (d = new Date()) => d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
const NBA_PBP_ABBR = { GS: 'GSW', NY: 'NYK', SA: 'SAS', NO: 'NOP', UTAH: 'UTA', WSH: 'WAS' };
function schemeGet(sport) {
  if (sport !== 'NBA' && sport !== 'NFL') return null;
  if (!SCH.d[sport]) { try { const c = JSON.parse(localStorage.getItem(`${SCH_KEY}.${sport}`) || 'null'); if (c) SCH.d[sport] = c; } catch {} }
  const c = SCH.d[sport];
  if ((!c || Date.now() - c.t > 12 * 3600e3) && !SCH.p[sport] && Date.now() - (SCH.fail[sport] || 0) > 10 * 60e3)
    SCH.p[sport] = schemeLoad(sport).catch(() => {}).finally(() => { SCH.p[sport] = null; });
  return c?.v || null;
}
async function schemeLoad(sport) {
  const v = {};
  try { const r = await fetch(`/api/scheme?sport=${sport}`); if (r.ok) { const j = await r.json(); v.cur = (sport === 'NBA' ? j.nba : j.nfl) || null; if (sport === 'NBA' && j.nbapt) v.pt = j.nbapt; } } catch {}
  if (sport === 'NFL') { const s = nflSeasonGuess(); for (const yr of [s - 1, s - 2]) { try { const r = await fetch(`data/nfl-cover-${yr}.json`); if (r.ok) { v.cover = await r.json(); break; } } catch {} } }
  if (!v.cur && !v.cover && !v.pt) { SCH.fail[sport] = Date.now(); return; }
  SCH.d[sport] = { t: Date.now(), v };
  try { localStorage.setItem(`${SCH_KEY}.${sport}`, JSON.stringify(SCH.d[sport])); } catch {}
  if (APP.view === 'props' && APP.whyOpen.size) renderPropFinder();   // open Why panels pick up the new data
}
// NBA defense from pbpstats opponent totals (the whole season), same metric names as the box-score read
function nbaDefFromPbp(t, Lg) {
  const M = x => { const fga = (x.FG2A || 0) + (x.FG3A || 0), g = x.GamesPlayed || 1, nn = v => Number.isFinite(v) ? v : null;
    return { pace: nn(x.Pace), drtg: nn(x.Points / x.OffPoss * 100), tpaR: nn(x.FG3A / fga), tpP: nn(x.FG3M / x.FG3A), ftR: nn(x.FTA / fga), tov: nn(x.Turnovers / x.OffPoss),
      blk: x.Fg2aBlocked != null ? nn((x.Fg2aBlocked + (x.Fg3aBlocked || 0)) / g) : null, stl: nn(x.LiveBallTurnovers / g), reb: nn(x.Rebounds / g),
      rim: nn(x.AtRimFrequency), mid: nn((x.ShortMidRangeFrequency || 0) + (x.LongMidRangeFrequency || 0)), c3: nn(x.Corner3Frequency), rimAcc: nn(x.AtRimAccuracy), efg: nn(x.EfgPct), oreb: nn(x.OffFGReboundPct) }; };
  const a = M(t), L = M(Lg), n = t.GamesPlayed || 0, w = n / (n + 3), v = {}, d = {};
  for (const k of Object.keys(L)) { v[k] = a[k] == null || L[k] == null ? null : L[k] + (a[k] - L[k]) * w; d[k] = v[k] == null || !L[k] ? null : v[k] / L[k] - 1; }
  return { n, v, L, d, src: 'pbp' };
}
// NBA.com play types (uploaded daily from the owner's PC): labels, player lookup by name + team
const PT_LABEL = { Isolation: 'Isolation', Transition: 'Transition', PRBallHandler: 'P&R ball handler', PRRollman: 'P&R roll man', Postup: 'Post-up', Spotup: 'Spot-up', Handoff: 'Handoff', Cut: 'Cuts', OffScreen: 'Off screens', OffRebound: 'Putbacks' };
const PT_FOR = { nba_reb: ['OffRebound', 'PRRollman', 'Postup', 'Cut'], nba_ast: ['PRBallHandler', 'Isolation', 'Handoff', 'Postup'], nba_3pm: ['Spotup', 'OffScreen', 'Handoff', 'PRBallHandler', 'Transition'] };
const PT_IDX = new WeakMap(), ptLc = s => s.startsWith('P&R') ? s : s.toLowerCase();
function ptPlayer(PT, name, teamAb) {
  if (!PT?.players) return null;
  let idx = PT_IDX.get(PT); if (!idx) { idx = new Map(); for (const p of Object.values(PT.players)) { const k = normName(p.n); if (!idx.has(k)) idx.set(k, []); idx.get(k).push(p); } PT_IDX.set(PT, idx); }
  const c = idx.get(normName(name)) || [], hit = c.find(p => p.t === teamAb) || (c.length === 1 ? c[0] : null);
  if (hit) return hit;
  // ESPN vs NBA.com spelling ("Nic" / "Nicolas", "Herb" / "Herbert"): same last name on the same team, first name starting the same way
  const [f0, ...rest] = normName(name).split(' '), last = rest.join(' ');
  const alt = last ? Object.values(PT.players).filter(p => p.t === teamAb && normName(p.n).endsWith(' ' + last)) : [];
  return alt.length === 1 && normName(alt[0].n)[0] === f0?.[0] ? alt[0] : null;
}
function defStyleHtml(r, ev) {
  if (!ev) return '';
  const sport = ev.sport, isAway = r.team === ev.awayAbbr, oppId = isAway ? ev.homeTeamId : ev.awayTeamId, oppAb = isAway ? ev.homeAbbr : ev.awayAbbr, opp = esc(oppAb);
  const pc = x => `${(x * 100).toFixed(0)}%`, sg = d => `${d >= 0 ? '+' : ''}${(d * 100).toFixed(0)}%`, f1 = x => (+x).toFixed(1), pp = d => `${d >= 0 ? '+' : ''}${(d * 100).toFixed(0)} pts`;
  const good = [], bad = [], tags = [], groups = [], me = [], src = [];
  let grp = null; const group = lab => { grp = { lab, t: [] }; groups.push(grp); };
  // tile: d = relative change vs league (or absolute points when abs=true); upGood: true/false = that direction helps the offense, null = neutral
  const tile = (lab, val, lgv, d, upGood, abs) => { if (d == null || !Number.isFinite(d)) return; if (!grp) group(''); const cls = upGood == null || Math.abs(d) < 0.03 ? '' : (d > 0) === upGood ? 'g' : 'b'; grp.t.push(`<div class="ds-t ${cls}"><span>${lab}</span><b class="mono">${val}</b><em>league ${lgv} · ${abs ? pp(d) : sg(d)}</em></div>`); };
  let head = '', expl = '', scheme = '';
  if (sport === 'NBA') {
    const S = schemeGet('NBA')?.cur, ST = S?.teams?.[NBA_PBP_ABBR[oppAb] || oppAb];
    let D = ST && S.league && ST.GamesPlayed >= 3 ? nbaDefFromPbp(ST, S.league) : null;
    if (D) src.push(`${opp}'s whole season so far (${D.n} games) from pbpstats.com, built on the NBA's own play-by-play`);
    else { D = nbaDefStyle(oppId); if (D) src.push(`${opp}'s last ${D.n} box scores (shot locations from ESPN's play-by-play)`); }
    if (!D) return '';
    const v = D.v, L = D.L, d = D.d, P = nbaPlayerStyle(r.playerId), mk = r.market, pos = r.mx?.pos;
    const rimLow = d.rim != null && d.rim <= -0.06, rimHigh = d.rim != null && d.rim >= 0.06, rimTough = d.rimAcc != null && d.rimAcc <= -0.035, rimSoftAcc = d.rimAcc != null && d.rimAcc >= 0.035;
    const thrHigh = d.tpaR >= 0.06, thrLow = d.tpaR <= -0.06, hawk = d.tov >= 0.06 || d.stl >= 0.12, rimProt = (rimLow || rimTough || (d.blk >= 0.15 && !rimHigh)) && !rimSoftAcc, rimSoft = (rimHigh || rimSoftAcc) && !rimTough;
    if (rimProt && thrHigh) { head = 'Paint-protecting defense'; expl = 'they pack the paint and live with jump shots (drop-coverage style)'; }
    else if (thrLow && !rimProt) { head = 'Perimeter-pressure defense'; expl = 'they chase shooters off the three-point line and let teams drive (switch-heavy style)'; }
    else if (hawk) { head = 'Aggressive, ball-hawking defense'; expl = 'they jump passing lanes and gamble for steals'; }
    else if (d.drtg >= 0.04) { head = 'Leaky defense'; expl = 'teams score efficiently against them no matter where they shoot'; }
    else if (d.drtg <= -0.04) { head = 'Stingy, disciplined defense'; expl = 'they take away easy shots without gambling'; }
    else { head = 'Balanced defense'; expl = 'nothing extreme: close to league average in most areas'; }
    if (d.pace >= 0.025) tags.push('⚡ Fast pace'); if (d.pace <= -0.025) tags.push('🐢 Slow pace');
    if (rimProt) tags.push('🧱 Walls off the rim'); else if (d.blk >= 0.15) tags.push('✋ Lots of blocks'); if (rimSoft) tags.push('🚪 Soft at the rim');
    if (thrHigh) tags.push('🎯 Gives up threes'); if (thrLow) tags.push('🏃 Runs shooters off the line'); if (d.c3 != null && d.c3 >= 0.12) tags.push('📐 Leaves the corners open');
    if (d.mid != null && d.mid >= 0.1) tags.push('📏 Forces midrange');
    if (hawk) tags.push('🖐️ Forces turnovers'); else if (d.tov <= -0.06) tags.push('😴 Rarely forces turnovers');
    if (d.ftR >= 0.08) tags.push('🚨 Fouls a lot'); if (d.ftR <= -0.08) tags.push('✋ Rarely fouls');
    if (d.oreb != null && d.oreb >= 0.06) tags.push('🔁 Gives up offensive boards');
    group('How teams score on them');
    tile('Pace (poss/48)', f1(v.pace), f1(L.pace), d.pace, true); tile('Pts allowed / 100', f1(v.drtg), f1(L.drtg), d.drtg, true);
    if (v.efg != null) tile('eFG% allowed', pc(v.efg), pc(L.efg), d.efg, true);
    if (v.rim != null) tile('Shots at the rim', pc(v.rim), pc(L.rim), d.rim, true);
    if (v.rimAcc != null) tile('FG% at the rim', pc(v.rimAcc), pc(L.rimAcc), d.rimAcc, true);
    if (v.mid != null) tile('Midrange shots', pc(v.mid), pc(L.mid), d.mid, null);
    tile('Shots from three', pc(v.tpaR), pc(L.tpaR), d.tpaR, null); if (v.c3 != null) tile('Corner threes', pc(v.c3), pc(L.c3), d.c3, true);
    tile('3P% allowed', pc(v.tpP), pc(L.tpP), d.tpP, true);
    group('Pressure & glass');
    tile('Free throws per shot', v.ftR.toFixed(2), L.ftR.toFixed(2), d.ftR, true); tile('Turnovers forced', pc(v.tov), pc(L.tov), d.tov, false);
    if (v.blk != null) tile('Blocks / g', f1(v.blk), f1(L.blk), d.blk, false); if (v.stl != null) tile('Steals / g', f1(v.stl), f1(L.stl), d.stl, false);
    if (v.oreb != null) tile('Opp off. rebound %', pc(v.oreb), pc(L.oreb), d.oreb, true); else tile('Opp rebounds / g', f1(v.reb), f1(L.reb), d.reb, true);
    // his game
    const shooter = mk === 'nba_3pm' || (P && P.tpaR >= 0.42 && P.tpaG >= 4), slasher = P ? (P.tpaR <= 0.3 || P.ftR >= 0.33) : pos === 'C', big = pos === 'C' || (P && P.reb36 >= 9.5);
    const handler = P ? (P.ast36 >= 6 || P.to36 >= 3) : pos === 'G' && mk === 'nba_ast';
    if (P) me.push(`${f1(P.mpg)} min`, `${f1(P.fgaG)} shots/g`, `${pc(P.tpaR)} from three`, `${P.ftR.toFixed(2)} FT per shot`, `${f1(P.ast36)} ast/36`, `${f1(P.reb36)} reb/36`, `${f1(P.to36)} TO/36`);
    const roles = [shooter && '🎯 Shooter', slasher && '🏀 Attacks the rim', big && '💪 Big / rebounder', handler && '🧠 Ball handler'].filter(Boolean);
    // why he could thrive / struggle
    if (d.pace >= 0.025) good.push(`<b>Fast game:</b> ${opp} play at ${f1(v.pace)} possessions per 48 (league ${f1(L.pace)}). More possessions means more shots, rebounds and assists for everyone.`);
    if (d.pace <= -0.025) bad.push(`<b>Slow game:</b> ${opp} play at ${f1(v.pace)} possessions per 48 (league ${f1(L.pace)}). Fewer possessions, fewer chances to pile up stats.`);
    if (d.drtg >= 0.04) good.push(`<b>Leaky defense:</b> ${opp} allow ${f1(v.drtg)} points per 100 possessions (league ${f1(L.drtg)}).`);
    if (d.drtg <= -0.04) bad.push(`<b>Elite defense:</b> ${opp} allow only ${f1(v.drtg)} points per 100 possessions (league ${f1(L.drtg)}).`);
    if (shooter && ['nba_pts', 'nba_3pm', 'nba_pra'].includes(mk)) {
      if (thrHigh) good.push(`<b>Open threes:</b> ${pc(v.tpaR)} of shots against ${opp} are threes (league ${pc(L.tpaR)}): they sag off shooters. ${P ? `He takes ${pc(P.tpaR)} of his shots from deep (${f1(P.tpaG)} a game).` : ''}`);
      if (thrLow) bad.push(`<b>Run off the line:</b> only ${pc(v.tpaR)} of shots against ${opp} are threes (league ${pc(L.tpaR)}). They close out hard on shooters like him${P ? ` (${pc(P.tpaR)} of his shots are threes)` : ''}.`);
      if (d.c3 != null && d.c3 >= 0.12) good.push(`<b>Open corners:</b> ${pc(v.c3)} of shots against ${opp} are corner threes (league ${pc(L.c3)}), the easiest three in the game.`);
      if (d.tpP >= 0.05) good.push(`Opponents hit ${pc(v.tpP)} of their threes against ${opp} (league ${pc(L.tpP)}).`);
      if (d.tpP <= -0.05) bad.push(`Opponents hit only ${pc(v.tpP)} of their threes against ${opp} (league ${pc(L.tpP)}).`);
    }
    if ((slasher || big) && ['nba_pts', 'nba_pra', 'nba_reb'].includes(mk)) {
      if (rimSoft) good.push(`<b>Soft inside:</b> ${v.rim != null ? `${pc(v.rim)} of shots against ${opp} come at the rim (league ${pc(L.rim)})` : ''}${v.rimAcc != null ? `${v.rim != null ? ' and ' : ''}teams shoot ${pc(v.rimAcc)} there (league ${pc(L.rimAcc)})` : ''}. Good for a player who ${big ? 'works around the basket' : 'attacks the paint'}.`);
      if (rimProt) bad.push(`<b>Rim protection:</b> ${v.rimAcc != null ? `teams shoot only ${pc(v.rimAcc)} at the rim against ${opp} (league ${pc(L.rimAcc)})` : v.rim != null ? `only ${pc(v.rim)} of shots against ${opp} come at the rim (league ${pc(L.rim)})` : `${opp} block a lot of shots`}${v.blk != null ? `, with ${f1(v.blk)} blocks a game (league ${f1(L.blk)})` : ''}. Tough for a player who ${big ? 'scores inside' : 'lives in the paint'}.`);
    }
    if (P && P.ftR >= 0.3 && mk !== 'nba_reb' && mk !== 'nba_ast') {
      if (d.ftR >= 0.08) good.push(`<b>Free throws:</b> ${opp} foul a lot (${v.ftR.toFixed(2)} free throws per shot vs ${L.ftR.toFixed(2)}), and he gets to the line often (${P.ftR.toFixed(2)} per shot).`);
      if (d.ftR <= -0.08) bad.push(`<b>Few free throws:</b> ${opp} rarely foul (${v.ftR.toFixed(2)} free throws per shot vs ${L.ftR.toFixed(2)}), which takes away part of his scoring (${P.ftR.toFixed(2)} FT per shot).`);
    }
    if (handler || mk === 'nba_ast') {
      if (hawk) bad.push(`<b>Pressure on the ball:</b> ${opp} force turnovers on ${pc(v.tov)} of possessions (league ${pc(L.tov)})${v.stl != null ? ` with ${f1(v.stl)} steals a game` : ''}. Risky for a playmaker${P ? ` (${f1(P.to36)} TO per 36)` : ''}.`);
      if (d.tov <= -0.06) good.push(`<b>Clean possessions:</b> ${opp} rarely force turnovers (${pc(v.tov)} of possessions vs ${pc(L.tov)}). More time to run the offense${P ? ` for a ${f1(P.ast36)}-assists-per-36 passer` : ''}.`);
      if (mk === 'nba_ast' && d.tpP >= 0.05) good.push(`Shooters hit ${pc(v.tpP)} from three against ${opp}: more of his passes turn into assists.`);
    }
    if (mk === 'nba_reb' || mk === 'nba_pra' || big) {
      if (v.oreb != null) { if (d.oreb >= 0.06) good.push(`<b>Glass:</b> teams grab ${pc(v.oreb)} of their own misses against ${opp} (league ${pc(L.oreb)}). They don't finish possessions on the boards.`); if (d.oreb <= -0.06) bad.push(`<b>Glass:</b> teams grab only ${pc(v.oreb)} of their own misses against ${opp} (league ${pc(L.oreb)}). They control the boards.`); }
      else { if (d.reb >= 0.05) good.push(`<b>Glass:</b> opponents grab ${f1(v.reb)} rebounds a game against ${opp} (league ${f1(L.reb)}).`); if (d.reb <= -0.05) bad.push(`<b>Glass:</b> opponents grab only ${f1(v.reb)} rebounds a game against ${opp} (league ${f1(L.reb)}).`); }
    }
    const f = r.mx?.posF?.[NBA_STATS[mk] || 'pts'], posName = { G: 'guards', F: 'forwards', C: 'centers' }[pos];
    if (f && posName && Math.abs(f - 1) >= 0.05) (f > 1 ? good : bad).push(`<b>Vs his position:</b> ${opp} give ${posName} ${f > 1 ? '+' : ''}${Math.round((f - 1) * 100)}% ${({ pts: 'points', reb: 'rebounds', ast: 'assists', tpm: 'threes' })[NBA_STATS[mk] || 'pts']} compared with an average defense (recent box scores).`);
    // ---- NBA.com play types: how they defend each kind of play, and how he scores
    const PT = schemeGet('NBA')?.pt, TT = PT?.teams?.[NBA_PBP_ABBR[oppAb] || oppAb];
    if (TT && PT.league) {
      const LG = PT.league, rankTxt = p => p >= 0.8 ? 'one of the best defenses at it' : p >= 0.6 ? 'better than most' : p <= 0.2 ? 'one of the worst defenses at it' : p <= 0.4 ? 'worse than most' : 'about average';
      const types = Object.keys(TT).filter(t => LG[t]).sort((a, b) => TT[b][0] - TT[a][0]);
      group(`Defense by play type (NBA.com, ${esc(PT.season || '')})`);
      for (const t of types.slice(0, 8)) { const [fq, ppp, pctl] = TT[t]; tile(`${PT_LABEL[t] || t} · ${pc(fq)} of plays`, `${ppp.toFixed(2)} pts/play`, LG[t].ppp.toFixed(2), ppp / LG[t].ppp - 1, true); }
      const strong = types.filter(t => TT[t][0] >= 0.05 && TT[t][1] <= LG[t].ppp - 0.07).slice(0, 2), weak = types.filter(t => TT[t][0] >= 0.05 && TT[t][1] >= LG[t].ppp + 0.07).slice(0, 2);
      for (const t of strong) tags.push(`🛡️ Strong vs ${ptLc(PT_LABEL[t])}`); for (const t of weak) tags.push(`🩸 Weak vs ${ptLc(PT_LABEL[t])}`);
      const me2 = ptPlayer(PT, r.name, NBA_PBP_ABBR[r.team] || r.team);
      if (me2) {
        const mine = Object.entries(me2.pt).filter(([t]) => LG[t]).sort((a, b) => b[1][0] - a[1][0]);
        if (mine.length) me.push(`plays: ${mine.slice(0, 4).map(([t, v]) => `${PT_LABEL[t]} ${pc(v[0])} (${v[1].toFixed(2)} pts/play)`).join(' · ')}`);
        const rel = PT_FOR[mk] || Object.keys(PT_LABEL);
        let k = 0;
        for (const [t, v] of mine) {
          if (k >= 3 || !rel.includes(t) || v[0] < 0.08 || v[2] < 15 || !TT[t]) continue;
          const [fq, oppPpp, pctl] = TT[t], dd = oppPpp - LG[t].ppp, lab = PT_LABEL[t];
          const his = `${pc(v[0])} of his plays are ${ptLc(lab)} (${v[1].toFixed(2)} pts per play${v[3] != null ? `, ${Math.round(v[3] * 100)}th percentile` : ''})`;
          if (dd >= 0.05) { good.push(`<b>${lab}:</b> ${his}, and ${opp} allow ${oppPpp.toFixed(2)} per play there (league ${LG[t].ppp.toFixed(2)}), ${rankTxt(pctl)}.`); k++; }
          else if (dd <= -0.05) { bad.push(`<b>${lab}:</b> ${his}, but ${opp} allow only ${oppPpp.toFixed(2)} per play there (league ${LG[t].ppp.toFixed(2)}), ${rankTxt(pctl)}.`); k++; }
        }
      }
      src.push(`NBA.com play-type data (Synergy), updated ${PT.built ? new Date(PT.built).toLocaleDateString([], { month: 'short', day: 'numeric' }) : ''}`);
    }
    return wrap(D.src === 'pbp' ? `season, ${D.n} games` : `last ${D.n} games`, roles);
  }
  if (sport === 'NFL' || sport === 'CFB') {
    const g = (r.slot.match(/QB|RB|WR|TE/) || [''])[0], mk = r.market, roles = [{ QB: '🎯 Quarterback', RB: '🏃 Running back', WR: '🙌 Receiver', TE: '🙌 Tight end' }[g]].filter(Boolean);
    const air = /^(pass|rec)/.test(mk) || (/td/.test(mk) && g !== 'RB'), ground = /^rush/.test(mk) || (/td/.test(mk) && g === 'RB');
    // ---- the real scheme (nflverse): this season's charting + last season's coverage
    const SC = sport === 'NFL' ? schemeGet('NFL') : null, F = SC?.cur?.teams?.[oppAb], FL = SC?.cur?.league, C = SC?.cover?.teams?.[oppAb], CL = SC?.cover?.league;
    const Pc = SC?.cur?.players?.[String(r.playerId)], Pv = SC?.cover?.players?.[String(r.playerId)], cs = SC?.cover?.season, ns = SC?.cur?.season;
    const shellName = k => k === '2_MAN' ? '2-Man' : k.replace('COVER_', 'Cover ');
    if (F && FL) {
      const parts = [];
      if (F.blitz - FL.blitz >= 0.06) parts.push('blitz-heavy'); else if (F.blitz - FL.blitz <= -0.07) parts.push('four-man-rush');
      if (C && CL) { if (C.man - CL.man >= 0.08) parts.push('man-coverage'); else if (C.zone - CL.zone >= 0.07) parts.push('zone-coverage'); }
      if (F.light - FL.light >= 0.08) parts.push('light-box'); else if (F.heavy - FL.heavy >= 0.04) parts.push('box-stacking');
      const top = C ? Object.entries(C.shell).slice(0, 2).map(([k, v]) => `${shellName(k)}: ${pc(v)}`).join(' · ') : '';
      scheme = `<div class="ds-scheme">Scheme: <b>${parts.length ? parts.join(', ').replace(/^./, c => c.toUpperCase()) + ' defense' : 'Middle-of-the-road looks'}</b>${top ? ` <span class="muted">· favorite coverages ${top} (${cs})</span>` : ''}</div>`;
      if (F.blitz - FL.blitz >= 0.06) tags.push('🔥 Blitzes a lot'); if (F.blitz - FL.blitz <= -0.07) tags.push('🧊 Rarely blitzes');
      if (C && C.man - CL.man >= 0.08) tags.push('👤 Man-heavy'); if (C && C.zone - CL.zone >= 0.07) tags.push('🕸️ Zone-heavy');
      if (C && C.pressure - CL.pressure >= 0.03) tags.push('😤 Gets pressure');
      if (F.light - FL.light >= 0.08) tags.push('🪶 Light boxes'); if (F.heavy - FL.heavy >= 0.04) tags.push('📦 Stacks the box');
      if (F.xpl - FL.xpl >= 0.015) tags.push('💣 Gives up explosive passes');
      group(`This season's charting (${ns})`);
      tile('Blitz rate', pc(F.blitz), pc(FL.blitz), F.blitz - FL.blitz, null, true); tile('Pass rushers', f1(F.rushers), f1(FL.rushers), F.rushers / FL.rushers - 1, null);
      tile('Yds / dropback', f1(F.ydb), f1(FL.ydb), F.ydb / FL.ydb - 1, true); tile('20+ yd pass plays', pc(F.xpl), pc(FL.xpl), F.xpl - FL.xpl, true, true);
      tile('When they blitz', `${f1(F.yBlitz)} y/db`, `${f1(FL.yBlitz)}`, F.yBlitz / FL.yBlitz - 1, true); tile("When they don't", `${f1(F.yNoBlitz)} y/db`, `${f1(FL.yNoBlitz)}`, F.yNoBlitz / FL.yNoBlitz - 1, true);
      tile('Light box (≤6) on runs', pc(F.light), pc(FL.light), F.light - FL.light, true, true); tile('Stacked box (8+)', pc(F.heavy), pc(FL.heavy), F.heavy - FL.heavy, false, true);
      tile('Yds / carry', f1(F.ypc), f1(FL.ypc), F.ypc / FL.ypc - 1, true); tile('10+ yd runs', pc(F.xrun), pc(FL.xrun), F.xrun - FL.xrun, true, true);
      src.push(`this season's FTN play-by-play charting via nflverse (${F.db} dropbacks, ${F.runs} runs)`);
    }
    if (C && CL) {
      group(`Coverage (${cs} season)`);
      tile('Man coverage', pc(C.man), pc(CL.man), C.man - CL.man, null, true); tile('Zone coverage', pc(C.zone), pc(CL.zone), C.zone - CL.zone, null, true);
      tile('Pressure rate', pc(C.pressure), pc(CL.pressure), C.pressure - CL.pressure, false, true);
      tile('Yds/db vs their man', f1(C.yMan), f1(CL.yMan), C.yMan / CL.yMan - 1, true); tile('Yds/db vs their zone', f1(C.yZone), f1(CL.yZone), C.yZone / CL.yZone - 1, true);
      for (const [k, v] of Object.entries(C.shell).slice(0, 3)) tile(shellName(k), pc(v), pc(CL.shell[k] || 0), v - (CL.shell[k] || 0), null, true);
      src.push(`${cs} coverage data (NFL Next Gen Stats via nflverse, ${C.n} dropbacks); coaching changes can shift a team's coverage from year to year`);
    }
    // his splits vs these looks
    if (Pv?.yptM != null) me.push(`${f1(Pv.yptM)} yds/target vs man · ${f1(Pv.yptZ)} vs zone (${cs})`);
    if (Pc?.yptB != null && Pc.yptNB != null) me.push(`${f1(Pc.yptB)} yds/target vs blitz · ${f1(Pc.yptNB)} without (${ns})`);
    if (Pc?.ydbB != null && Pc.ydbNB != null) me.push(`${f1(Pc.ydbB)} yds/dropback vs blitz · ${f1(Pc.ydbNB)} without (${ns})`);
    if (Pv?.ydbM != null) me.push(`${f1(Pv.ydbM)} yds/dropback vs man · ${f1(Pv.ydbZ)} vs zone (${cs})`);
    if (Pc?.ypcL != null || Pc?.ypcH != null) me.push(`${Pc.ypc} ypc${Pc.ypcL != null ? ` · ${f1(Pc.ypcL)} vs light boxes` : ''}${Pc.ypcH != null ? ` · ${f1(Pc.ypcH)} vs 8+ in the box` : ''} (${ns})`);
    if (air && C && CL) {
      const tilt = C.man - CL.man;
      if (Pv?.yptM != null && Math.abs(tilt) >= 0.06) { const edge = Pv.yptM - Pv.yptZ, likes = tilt > 0 ? edge : -edge, kind = tilt > 0 ? 'man' : 'zone';
        if (Math.abs(edge) >= 1) (likes > 0 ? good : bad).push(`<b>Coverage matchup:</b> ${opp} played ${kind} on ${pc(tilt > 0 ? C.man : C.zone)} of dropbacks in ${cs} (league ${pc(tilt > 0 ? CL.man : CL.zone)}), and he averaged ${f1(Pv.yptM)} yards per target vs man and ${f1(Pv.yptZ)} vs zone.`); }
      if (Pv?.ydbM != null && Math.abs(tilt) >= 0.06) { const edge = Pv.ydbM - Pv.ydbZ, likes = tilt > 0 ? edge : -edge, kind = tilt > 0 ? 'man' : 'zone';
        if (Math.abs(edge) >= 0.6) (likes > 0 ? good : bad).push(`<b>Coverage matchup:</b> ${opp} lean on ${kind} (${pc(tilt > 0 ? C.man : C.zone)}, league ${pc(tilt > 0 ? CL.man : CL.zone)}); he averaged ${f1(Pv.ydbM)} yards per dropback vs man and ${f1(Pv.ydbZ)} vs zone in ${cs}.`); }
      if (g === 'QB' && C.pressure - CL.pressure >= 0.03) bad.push(`<b>Pressure:</b> ${opp} pressured the QB on ${pc(C.pressure)} of dropbacks in ${cs} (league ${pc(CL.pressure)}).`);
      if (g === 'QB' && C.pressure - CL.pressure <= -0.03) good.push(`<b>Clean pockets:</b> ${opp} pressured the QB on only ${pc(C.pressure)} of dropbacks in ${cs} (league ${pc(CL.pressure)}).`);
    }
    if (air && F && FL) {
      const bt = F.blitz - FL.blitz, P2 = Pc?.yptB != null && Pc.yptNB != null ? [Pc.yptB, Pc.yptNB, 'target', 1.5] : Pc?.ydbB != null && Pc.ydbNB != null ? [Pc.ydbB, Pc.ydbNB, 'dropback', 0.8] : null;
      if (P2 && Math.abs(bt) >= 0.05) { const edge = P2[0] - P2[1], likes = bt > 0 ? edge : -edge; if (Math.abs(edge) >= P2[3]) (likes > 0 ? good : bad).push(`<b>Blitz matchup:</b> ${opp} blitz on ${pc(F.blitz)} of dropbacks (league ${pc(FL.blitz)}), and he averages ${f1(P2[0])} yards per ${P2[2]} against the blitz vs ${f1(P2[1])} without it.`); }
      if (bt >= 0.05 && F.yBlitz - F.yNoBlitz >= 1) good.push(`<b>Their blitz gets burned:</b> ${opp} give up ${f1(F.yBlitz)} yards per dropback when they blitz vs ${f1(F.yNoBlitz)} when they don't.`);
      if (F.xpl - FL.xpl >= 0.015) good.push(`<b>Big plays:</b> ${pc(F.xpl)} of dropbacks against ${opp} go for 20+ yards (league ${pc(FL.xpl)}).`);
      if (F.xpl - FL.xpl <= -0.015) bad.push(`<b>No big plays:</b> only ${pc(F.xpl)} of dropbacks against ${opp} go for 20+ yards (league ${pc(FL.xpl)}).`);
    }
    if (ground && F && FL) {
      if (Pc?.ypcL != null && F.light - FL.light >= 0.06 && Pc.ypcL >= Pc.ypc) good.push(`<b>Light boxes:</b> ${opp} have 6 or fewer in the box on ${pc(F.light)} of runs (league ${pc(FL.light)}), and he averages ${f1(Pc.ypcL)} yards per carry against light boxes.`);
      else if (F.light - FL.light >= 0.08) good.push(`<b>Light boxes:</b> ${opp} have 6 or fewer in the box on ${pc(F.light)} of runs (league ${pc(FL.light)}): more room to run.`);
      if (F.heavy - FL.heavy >= 0.04) bad.push(`<b>Stacked boxes:</b> ${opp} put 8+ in the box on ${pc(F.heavy)} of runs (league ${pc(FL.heavy)})${Pc?.ypcH != null ? `; he averages ${f1(Pc.ypcH)} yards per carry against those` : ''}.`);
      if (F.xrun - FL.xrun >= 0.015) good.push(`${pc(F.xrun)} of runs against ${opp} go for 10+ yards (league ${pc(FL.xrun)}).`);
    }
    // ---- results-based read from recent box scores (yards, TDs allowed)
    const D = defenseProfile(sport, oppId), R = D?.raw;
    if (R?.passYds && R.rushYds) {
      const q = k => R[k] ? R[k].pg / R[k].lpg - 1 : null, rat = (a, b) => R[a] && R[b] ? [R[a].pg / R[b].pg, R[a].lpg / R[b].lpg] : null;
      const pY = q('passYds'), rY = q('rushYds'), ypa = rat('passYds', 'passAtt'), ypc = rat('rushYds', 'rushAtt'), cmp = rat('cmp', 'passAtt');
      const tdQ = R.passTD && R.rushTD ? (R.passTD.pg + R.rushTD.pg) / (R.passTD.lpg + R.rushTD.lpg) - 1 : null, ydQ = (R.passYds.pg + R.rushYds.pg) / (R.passYds.lpg + R.rushYds.lpg) - 1;
      if (pY >= 0.08 && rY <= -0.05) { head = 'Pass funnel'; expl = 'stout against the run, so teams beat them through the air'; }
      else if (rY >= 0.08 && pY <= -0.05) { head = 'Run funnel'; expl = 'they take away the pass, so teams run on them'; }
      else if (ydQ >= 0.04 && tdQ != null && tdQ <= -0.12) { head = "Bend-don't-break"; expl = 'they give up yards between the 20s but tighten in the red zone'; }
      else if (ydQ >= 0.06) { head = 'Leaky defense'; expl = 'they give up yards both on the ground and through the air'; }
      else if (ydQ <= -0.06) { head = 'Stingy defense'; expl = 'tough against both the run and the pass'; }
      else { head = 'Balanced defense'; expl = 'close to league average against both the run and the pass'; }
      if (pY >= 0.08) tags.push('🛫 Beatable through the air'); if (pY <= -0.08) tags.push('🔒 Locks down the pass');
      if (rY >= 0.08) tags.push('🏃 Soft against the run'); if (rY <= -0.08) tags.push('🧱 Stuffs the run');
      if (tdQ != null && tdQ <= -0.15) tags.push('🚫 Tough in the red zone');
      group(`Last ${D.n} games (box scores)`);
      const tl = (lab, k, upGood, dig = 0) => R[k] && tile(lab, R[k].pg.toFixed(dig), R[k].lpg.toFixed(dig), q(k), upGood);
      tl('Pass yds / g', 'passYds', true); tl('Rush yds / g', 'rushYds', true);
      if (ypa) tile('Yards per pass', f1(ypa[0]), f1(ypa[1]), ypa[0] / ypa[1] - 1, true); if (cmp) tile('Completion % allowed', pc(cmp[0]), pc(cmp[1]), cmp[0] / cmp[1] - 1, true);
      tl('Pass TD / g', 'passTD', true, 1); tl('Rush TD / g', 'rushTD', true, 1);
      if (air) {
        if (pY >= 0.06) good.push(`<b>Weak pass defense:</b> ${opp} allow ${f1(R.passYds.pg)} passing yards a game (league ${f1(R.passYds.lpg)}).`);
        if (pY <= -0.06) bad.push(`<b>Strong pass defense:</b> ${opp} allow only ${f1(R.passYds.pg)} passing yards a game (league ${f1(R.passYds.lpg)}).`);
        if (cmp && cmp[0] - cmp[1] >= 0.03) good.push(`Teams complete ${pc(cmp[0])} of passes against ${opp} (league ${pc(cmp[1])}): soft coverage, easy catches.`);
        if (cmp && cmp[0] - cmp[1] <= -0.03) bad.push(`Only ${pc(cmp[0])} of passes are completed against ${opp} (league ${pc(cmp[1])}): tight coverage.`);
        if (rY <= -0.08) good.push(`<b>Pass funnel:</b> they stuff the run (${f1(R.rushYds.pg)} rush yds/g vs ${f1(R.rushYds.lpg)}), so offenses tend to throw more against them.`);
      }
      if (ground) {
        if (rY >= 0.06) good.push(`<b>Soft run defense:</b> ${opp} allow ${f1(R.rushYds.pg)} rushing yards a game (league ${f1(R.rushYds.lpg)}).`);
        if (rY <= -0.06) bad.push(`<b>Stout run defense:</b> ${opp} allow only ${f1(R.rushYds.pg)} rushing yards a game (league ${f1(R.rushYds.lpg)}).`);
        if (ypc && ypc[0] / ypc[1] <= 0.94) bad.push(`Only ${f1(ypc[0])} yards per carry against them lately (league ${f1(ypc[1])}).`);
        if (pY <= -0.08) good.push(`<b>Run funnel:</b> they shut down the pass, so teams lean on the run against them.`);
      }
      if (/td/.test(mk) && tdQ != null) { if (tdQ >= 0.12) good.push(`They allow ${f1(R.passTD.pg + R.rushTD.pg)} touchdowns a game (league ${f1(R.passTD.lpg + R.rushTD.lpg)}).`); if (tdQ <= -0.12) bad.push(`They allow only ${f1(R.passTD.pg + R.rushTD.pg)} touchdowns a game (league ${f1(R.passTD.lpg + R.rushTD.lpg)}).`); }
      src.push(`${opp}'s last ${D.n} box scores`);
    }
    if (!groups.length) return '';
    if (!head) { head = 'Defense'; expl = 'see the scheme numbers below'; }
    return wrap(F ? `${ns} season` : `last ${D?.n || 0} games`, roles);
  }
  return '';
  function wrap(span, roles) {
    const li = l => l.map(t => `<li>${t}</li>`).join('');
    return `<div class="why-sec"><div class="why-h">🧠 Defense he's facing <span class="muted">${opp}, ${span}</span></div>
      <div class="ds-head"><b>${opp} play a ${esc(head)}</b><span>: ${esc(expl)}.</span></div>${scheme}
      ${tags.length ? `<div class="ds-tags">${tags.map(t => `<span>${t}</span>`).join('')}</div>` : ''}
      ${groups.filter(x => x.t.length).map(x => `${x.lab ? `<div class="ds-glab">${esc(x.lab)}</div>` : ''}<div class="ds-grid">${x.t.join('')}</div>`).join('')}
      ${roles.length || me.length ? `<div class="ds-me"><b>His game:</b> ${roles.map(x => `<span class="ds-role">${x}</span>`).join('')}${me.length ? `<span class="muted"> ${me.join(' · ')}</span>` : ''}</div>` : ''}
      <div class="why-grid"><div class="why-col pro"><div class="xs b green">✅ Why he could thrive</div>${good.length ? `<ul class="why-list ds-l">${li(good)}</ul>` : '<div class="xs muted">Nothing in their style plays into his strengths.</div>'}</div>
        <div class="why-col con"><div class="xs b rose">⚠️ Where it could hurt him</div>${bad.length ? `<ul class="why-list ds-l">${li(bad)}</ul>` : '<div class="xs muted">Nothing in their style takes away what he does.</div>'}</div></div>
      <div class="xs muted" style="margin-top:.35rem">From ${src.join('; ')}, against league averages. Green tiles help offenses, red ones hurt them; grey is a style choice, not good or bad.${sport === 'NBA' ? ' Play-type labels like "drop coverage" are read from where teams shoot against them, not a scouting report.' : ''}</div></div>`;
  }
}
APP.whyOpen = new Set();
const whyBtn = id => `<button type="button" class="xs why-btn${APP.whyOpen.has(id) ? ' on' : ''}" data-why="${esc(id)}" aria-expanded="${APP.whyOpen.has(id)}">Why ${APP.whyOpen.has(id) ? '▴' : '▾'}</button>`;
const whyRow = (id, cols) => APP.whyOpen.has(id) ? `<tr class="why-row" data-why-row="${esc(id)}"><td colspan="${cols}">${whyHtml(id)}</td></tr>` : '';
function onWhyClick(e) {
  const b = e.target.closest('[data-why]'); if (!b) return;
  const id = b.dataset.why, tr = b.closest('tr');
  if (APP.whyOpen.has(id)) { APP.whyOpen.delete(id); tr.nextElementSibling?.matches('.why-row') && tr.nextElementSibling.remove(); }
  else {
    APP.whyOpen.add(id);
    tr.insertAdjacentHTML('afterend', `<tr class="why-row" data-why-row="${esc(id)}"><td colspan="${tr.children.length}">${whyHtml(id)}</td></tr>`);
  }
  b.outerHTML = whyBtn(id);
}

// Prop Finder highlights: tier from the model's chance (and EV when the book is priced), the lower of the two wins
//   🟢 strong: model ≥ 58% or EV ≥ +8%   🟡 lean: in between   🔴 pass: model < 52% or EV < +3%
let PF_HL = null;
function pfTierRow(r, p, ev) {
  if (!r.binary) return pfTier(p, ev);
  const k = ev == null ? (p >= 0.5 ? 2 : p >= 0.35 ? 1 : 0) : ev >= 0.08 && p >= 0.25 ? 2 : ev >= 0.03 ? 1 : 0;
  return [{ k: 'pass', t: '🔴 Pass' }, { k: 'lean', t: '🟡 Lean' }, { k: 'strong', t: '🟢 Strong' }][k];
}
function pfTier(p, ev) {
  const tp = p >= 0.58 ? 2 : p >= 0.52 ? 1 : 0, te = ev == null ? tp : ev >= 0.08 ? 2 : ev >= 0.03 ? 1 : 0;
  return [{ k: 'pass', t: '🔴 Pass' }, { k: 'lean', t: '🟡 Lean' }, { k: 'strong', t: '🟢 Strong' }][Math.min(tp, te)];
}
function propTable(rows, withGame) {
  if (!rows.length) return '<div class="inset xs muted">No rows match.</div>';
  const hl = withGame && PF_HL;
  return `<div class="table-wrap"><table>
    <thead><tr>${withGame ? '<th>Game</th>' : ''}<th>Player</th><th>Role</th><th>Market</th><th>Proj</th><th>Fair line</th><th>Book line</th><th>Over</th><th>Under</th><th>Over %</th><th>Under %</th><th title="Model: the odds that match the model's chances (pushes excluded). Books: the sportsbooks' price with the margin removed.">Fair odds</th><th>Best EV</th></tr></thead>
    <tbody>${rows.map(r => {
      const x = propEval(r);
      const dM = Math.max(1e-9, x.p.over + x.p.under), mO = x.p.over / dM;
      const bF = x.bk?.over && x.bk?.under ? devig(x.bk.over, x.bk.under) : null;
      const L = hl ? hl.lean.get(r.id) || { side: mO >= 0.5 ? 'O' : 'U', p: Math.max(mO, 1 - mO) } : null, top = hl && hl.best.has(r.id);
      const sideEv = !hl ? null : L.side === 'O' ? x.evO : x.evU, tier = hl ? pfTier(L.p, sideEv) : null;
      return `<tr class="${top ? 'pf-top' : ''}">
        ${withGame ? `<td class="mono">${esc(r.game)}</td>` : ''}
        <td>${top ? `<div class="pf-best">🔥 Best in game · ${esc(r.label)} ${L.side === 'O' ? 'OVER' : 'UNDER'} ${pct(L.p, 0)}</div>` : ''}${hl ? `<span class="pf-tier ${tier.k}">${tier.t}</span> ` : ''}<b>${esc(r.name)}</b> <span class="muted mono">${esc(r.team)}</span>${r.status !== 'verified' ? ` <span class="badge s-${r.status}">${r.status[0].toUpperCase()}</span>` : ''}<div style="margin-top:.25rem">${whyBtn(r.id)}</div></td>
        <td class="mono">${r.slot}</td><td>${r.label}</td>
        <td class="mono b green">${r.mean.toFixed(1)}<div class="xs muted">${esc(r.basis || 'role')}</div></td>
        <td class="mono">${r.fair.toFixed(1)}</td>
        <td><input type="number" step="0.5" class="mono" data-pb="${esc(r.id)}" data-f="line" value="${x.bk?.line ?? ''}" placeholder="${r.fair.toFixed(1)}">${x.bk?.auto ? `<div class="xs green">auto · ${x.bk.nBooks || ''} books</div>` : x.bk ? '<div class="xs sky">yours</div>' : AF.miss?.[r.id] ? `<div class="xs muted">${esc(AF.miss[r.id])}</div>` : ''}${(() => { const mv = propMove(r.id); if (!mv || !mv.toward) return ''; return `<div class="xs ${mv.toward === 'over' ? 'green' : 'rose'}" title="opened ${mv.open.line} (${fmtOdds(mv.open.over)}/${fmtOdds(mv.open.under)}) at ${hhmm(mv.t0)}">${mv.dLine ? `${mv.dLine > 0 ? '▲' : '▼'} from ${mv.open.line}` : `${mv.toward === 'over' ? '▲' : '▼'} price → ${mv.toward}`}</div>`; })()}</td>
        <td><input type="number" step="5" class="mono" data-pb="${esc(r.id)}" data-f="over" value="${x.bk?.over ?? ''}" placeholder="−110">${x.bk?.overBook ? `<div class="xs muted">${esc(x.bk.overBook)}</div>` : ''}</td>
        <td><input type="number" step="5" class="mono" data-pb="${esc(r.id)}" data-f="under" value="${x.bk?.under ?? ''}" placeholder="−110">${x.bk?.underBook ? `<div class="xs muted">${esc(x.bk.underBook)}</div>` : ''}</td>
        <td class="mono ${hl && L.side === 'O' ? 'pf-p ' + pfTier(L.p, null).k : ''}">${pct(x.p.over)}</td><td class="mono ${hl && L.side === 'U' ? 'pf-p ' + pfTier(L.p, null).k : ''}">${pct(x.p.under)}</td>
        <td class="mono xs" style="white-space:nowrap"><div><span class="muted">Model</span> O <b>${fmtOdds(toAmerican(mO))}</b> · U <b>${fmtOdds(toAmerican(1 - mO))}</b></div>
          <div><span class="muted">Books</span> ${bF === null ? '<span class="muted">—</span>' : `O ${fmtOdds(toAmerican(bF))} · U ${fmtOdds(toAmerican(1 - bF))}`}</div>
          ${bF !== null && Math.abs(mO - bF) > 0.25 ? `<div class="amber" title="The model and the books are more than 25 points apart. Usually the model is missing news (minutes, injury, role) or the line is for a different spot. Open Why ▾ to see what drives the projection.">⚠ ${Math.round(Math.abs(mO - bF) * 100)} pts from books: check Why</div>` : ''}</td>
        <td class="mono ${x.best?.ev > 0 ? 'pos' : x.best ? 'neg' : 'muted'}">${x.best ? `${x.best.side} $${x.best.ev.toFixed(3)}` : '—'}</td>
</tr>${whyRow(r.id, withGame ? 13 : 12)}`;
    }).join('')}</tbody></table></div>`;
}

function tdTable(rows, withGame) {
  if (!rows.length) return '<div class="inset xs muted">No rows.</div>';
  const sorted = [...rows].map(r => {
    const odds = STORE.tdBook[r.id] ?? null;
    return { ...r, odds, ev: odds ? evPerDollar(r.prob, 1 - r.prob, odds) : null, edge: odds ? r.prob - implied(odds) : null };
  }).sort((a, b) => (b.ev ?? -9) - (a.ev ?? -9) || b.prob - a.prob);
  return `<div class="table-wrap"><table>
    <thead><tr>${withGame ? '<th>Game</th>' : ''}<th>Player</th><th>Role</th><th>Model</th><th>Fair odds</th><th>Book odds</th><th>Edge</th><th>EV / $1</th></tr></thead>
    <tbody>${sorted.map(r => `<tr>
      ${withGame ? `<td class="mono">${esc(r.game)}</td>` : ''}
      <td><b>${esc(r.name)}</b> <span class="muted mono">${esc(r.team)}</span>${r.status !== 'verified' ? ` <span class="badge s-${r.status}">${r.status[0].toUpperCase()}</span>` : ''}<div style="margin-top:.25rem">${whyBtn(r.id)}</div></td>
      <td class="mono">${r.slot}</td>
      <td class="mono b green">${pct(r.prob)}</td>
      <td class="mono">${fmtOdds(toAmerican(r.prob))}</td>
      <td><input type="number" step="5" class="mono" data-td="${esc(r.id)}" value="${r.odds ?? ''}" placeholder="—">${STORE.tdAuto?.[r.id] && r.odds ? `<div class="xs green">${esc(STORE.tdAuto[r.id].book)} · best of ${STORE.tdAuto[r.id].n}</div>` : !r.odds && AF.miss?.[r.id] ? `<div class="xs muted">${esc(AF.miss[r.id])}</div>` : ''}</td>
      <td class="mono ${r.edge > 0 ? 'pos' : r.edge !== null ? 'neg' : 'muted'}">${r.edge === null ? '—' : signed(r.edge * 100) + '%'}</td>
      <td class="mono ${r.ev > 0 ? 'green b' : r.ev !== null ? 'rose' : 'muted'}">${r.ev === null ? '—' : '$' + r.ev.toFixed(3)}</td>
</tr>${whyRow(r.id, withGame ? 8 : 7)}`).join('')}</tbody></table></div>`;
}

function renderPlayerTabs(sim) {
  setTimeout(renderAfStatus, 0);
  if (!SPORTS[sim.ev.sport].props) { $('tab-props').innerHTML = $('tab-td').innerHTML = $('tab-td30').innerHTML = ''; return; }
  if (!sim.gate.players) {
    const msg = `<div class="banner bad">Player markets blocked: ${esc(sim.gate.reason)}</div>`;
    $('tab-props').innerHTML = $('tab-td').innerHTML = $('tab-td30').innerHTML = msg;
    return;
  }
  const lines = sim.players.filter(r => !r.binary), tds = sim.players.filter(r => r.binary && r.market !== 'nba_30'), t30 = sim.players.filter(r => r.market === 'nba_30');
  const pasteBox = pre => `<div class="inset stack">
      <div class="row between xs"><b>Paste prices</b><span class="muted">One per line, e.g. <span class="mono">${pre === 'td30' ? 'Jayson Tatum +260' : 'CeeDee Lamb +125'}</span></span></div>
      <textarea id="${pre}Paste" rows="3" class="mono xs" placeholder="Player Name +125"></textarea>
      <div class="row"><button type="button" id="${pre}PasteBtn" data-paste="${pre}" class="btn-go">Apply</button><span id="${pre}PasteMsg" class="xs muted"></span></div>
    </div>`;
  $('tab-td30').innerHTML = sim.ev.sport !== 'NBA' ? '' : `<div class="xs muted">30+ points is priced from the books' <b>Over 29.5 points</b> line (alternate ladder), best price across books. Only players a book actually posts at 29.5 get a price. ${!hasOdds() ? '<span class="amber">Add your Odds API key on the Prop outliers tab to load prices.</span>' : ''}</div>
    <div class="xs green" id="td30AutoMsg"></div>${pasteBox('td30')}${tdTable(t30, false)}`;
  $('tab-props').innerHTML = `${OL_SPORTS[sim.ev.sport] ? '<div class="xs green" id="propsAutoMsg"></div>' : ''}<p class="note" style="margin:0">Projections blend each player's last 10 games (recent games weighted more) with his role and tonight's team projection. "role" under a number means no game log yet. Enter book lines to see EV.</p>${propTable(lines, false)}`;
  $('tab-td').innerHTML = `${sim.ev.sport === 'NBA' ? `<div class="xs muted">20+ points is priced from the books' <b>Over 19.5 points</b> line (alternate ladder), best price across books. ${!hasOdds() ? '<span class="amber">Add your Odds API key on the Prop outliers tab to load prices.</span>' : ''}</div>` : ''}
    <div class="xs green" id="tdAutoMsg"></div>${pasteBox('td')}${tdTable(tds, false)}`;
}


function propFinderRows() {
  const rows = [];
  for (const sim of APP.simCache.values()) if (sim.ev.sport === APP.sport && sim.gate.players) rows.push(...sim.players.filter(r => !r.binary || r.market === 'anytime_td'));
  return rows;
}
function renderPropFinder() {
  setTimeout(renderAfStatus, 0);
  const all = propFinderRows();
  const mk = $('pfMarket'), gm = $('pfGame');
  const prevM = mk.value, prevG = gm.value;
  const markets = [...new Map(all.map(r => [r.market, r.label])).entries()];
  const games = [...new Set(all.map(r => r.game))];
  mk.innerHTML = `<option value="">All markets</option>${markets.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}`;
  gm.innerHTML = `<option value="">All games</option>${games.map(g => `<option>${esc(g)}</option>`).join('')}`;
  mk.value = markets.some(([k]) => k === prevM) ? prevM : '';
  gm.value = games.includes(prevG) ? prevG : '';
  const q = $('pfSearch').value.trim().toLowerCase();
  STORE.pf = { sort: 'ev', side: 'all', ...(STORE.pf || {}) };
  $('pfSort').value = STORE.pf.sort; $('pfSide').value = STORE.pf.side;
  // the model's side for each row: binary bets are "yes" (over); otherwise whichever of over/under it gives more
  const lean = r => { if (r.binary) return { side: 'O', p: r.prob };
    const e = propEval(r), d = Math.max(1e-9, e.p.over + e.p.under), pO = e.p.over / d; return { side: pO >= 0.5 ? 'O' : 'U', p: Math.max(pO, 1 - pO), e }; };
  const sortVal = r => {
    const k = STORE.pf.sort, L = lean(r);
    if (k === 'model') return L.p;
    if (k === 'fair' && r.binary) { const o = STORE.tdBook[r.id]; return o ? implied(o) / ONE_SIDED_HOLD : null; }
    if (k === 'hit' && r.binary) { const lg = logAll(APP.sport, r.playerId, r.market); if (!lg?.length) return null; const w = lg.slice(0, 10); return w.filter(g => g.v > 0.5).length / w.length; }
    if (k === 'fair') { const bk = STORE.propBook[r.id]; if (r.binary || !bk?.over || !bk?.under) return null; const f = devig(bk.over, bk.under); return L.side === 'O' ? f : 1 - f; }
    if (k === 'hit') { if (r.binary) return null; const logs = logAll(APP.sport, r.playerId, r.market); const line = propEval(r).line; if (!logs?.length || line == null) return null;
      const win = (logs.length >= 10 ? logs.slice(0, 10) : logs).filter(g => g.v !== line); if (!win.length) return null; const o = win.filter(g => g.v > line).length / win.length; return L.side === 'O' ? o : 1 - o; }
    return r.binary ? (STORE.tdBook[r.id] ? evPerDollar(r.prob, 1 - r.prob, STORE.tdBook[r.id]) : null) : (propEval(r).best?.ev ?? null);
  };
  // 🔥 the model's most likely prop to hit in each category (market) of every game, on the side the model leans
  const bestBy = new Map(), leanOf = new Map();
  // only props with a real sportsbook line count (the model's own fair line is ~50/50 by design), and not ones where
  // the model and the books are 25+ points apart (usually missing news: minutes, injury, role)
  const eligible = r => { if (r.binary) return Boolean(STORE.tdBook[r.id]); const e = propEval(r), bk = e.bk; if (bk?.line == null) return false;
    if (bk.over && bk.under) { const d = Math.max(1e-9, e.p.over + e.p.under); if (Math.abs(e.p.over / d - devig(bk.over, bk.under)) > 0.25) return false; } return true; };
  for (const r of all) { const L = lean(r); leanOf.set(r.id, L); if (!eligible(r)) continue; const k = `${r.game}|${r.market}`, cur = bestBy.get(k); if (!cur || L.p > leanOf.get(cur.id).p) bestBy.set(k, r); }
  PF_HL = { best: new Set([...bestBy.values()].map(r => r.id)), lean: leanOf };
  $('pfBestOnly').checked = Boolean(STORE.pf.best);
  const rows = all.filter(r => (!STORE.pf.best || PF_HL.best.has(r.id)) && (!mk.value || r.market === mk.value) && (!gm.value || r.game === gm.value) &&
    (!q || r.name.toLowerCase().includes(q) || r.team.toLowerCase().includes(q)) && (!$('pfPriced').checked || propEval(r).priced) &&
    (STORE.pf.side === 'all' || lean(r).side === STORE.pf.side))
    .map(r => [r, sortVal(r)]).sort((a, b) => (b[1] ?? -9) - (a[1] ?? -9)).map(x => x[0]);
  // market chips (drive the hidden market select), view switch, summary
  $('pfChips').innerHTML = `<button type="button" class="pf-chip ${!mk.value ? 'on' : ''}" data-pfmk="">All</button>${markets.map(([k, l]) => `<button type="button" class="pf-chip ${mk.value === k ? 'on' : ''}" data-pfmk="${k}">${esc(l)}</button>`).join('')}`;
  const view = STORE.pf.view || 'cards';
  document.querySelectorAll('[data-pfview]').forEach(b => b.classList.toggle('on', b.dataset.pfview === view));
  const priced = rows.filter(r => propEval(r).priced).length, strong = rows.filter(r => { const L = PF_HL.lean.get(r.id), x = propEval(r); return pfTierRow(r, L.p, L.side === 'O' ? x.evO : x.evU).k === 'strong'; }).length;
  $('pfSummary').innerHTML = all.length ? `<span><b>${rows.length}</b> props</span><span><b>${new Set(rows.map(r => r.game)).size}</b> games</span><span><b>${priced}</b> with Vegas lines</span><span class="pf-s-strong"><b>${strong}</b> 🟢 strong</span><span class="pf-s-best"><b>${rows.filter(r => PF_HL.best.has(r.id)).length}</b> 🔥 best in game</span>` : '';
  $('pfBody').innerHTML = !all.length ? '<div class="pf-empty">Open a game with loaded rosters to fill the Prop Finder.</div>' : view === 'table' ? propTable(rows.filter(r => !r.binary), true) + (rows.some(r => r.binary) ? `<div class="pf-gh" style="margin-top:.8rem"><b>Anytime TD</b></div>${tdTable(rows.filter(r => r.binary), true)}` : '') : propCards(rows);
}
// Card layout: one clean row per prop, grouped by game (games in start order, props in the chosen sort order)
function propCards(rows) {
  if (!rows.length) return '<div class="pf-empty">No props match these filters.</div>';
  const byGame = new Map(); for (const r of rows) { if (!byGame.has(r.game)) byGame.set(r.game, []); byGame.get(r.game).push(r); }
  const start = g => { const ev = [...APP.simCache.values()].find(x => x.ev.sport === APP.sport && rows.some(r => r.game === g && r.id.includes(x.ev.eventId)))?.ev; return ev ? new Date(ev.start) : null; };
  const games = [...byGame.keys()].map(g => [g, start(g)]).sort((a, b) => (a[1] || 0) - (b[1] || 0));
  return games.map(([g, t]) => `<div class="pf-game"><div class="pf-gh"><b>${esc(g)}</b><span>${t ? t.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''} · ${byGame.get(g).length} props</span></div>${byGame.get(g).map(pfCard).join('')}</div>`).join('');
}
function pfCard(r) {
  if (r.binary) return pfCardTd(r);
  const x = propEval(r), L = PF_HL?.lean.get(r.id) || { side: 'O', p: 0.5 }, top = PF_HL?.best.has(r.id);
  const ev = L.side === 'O' ? x.evO : x.evU, tier = pfTier(L.p, ev), bk = x.bk, line = x.line;
  const bF = bk?.over && bk?.under ? devig(bk.over, bk.under) : null, bookSide = bF == null ? null : L.side === 'O' ? bF : 1 - bF;
  const price = L.side === 'O' ? bk?.over : bk?.under, book = L.side === 'O' ? bk?.overBook : bk?.underBook;
  // projection vs line gauge: line in the middle, projection placed by how far it is from the line (±40% of the line = edge)
  const span = Math.max(1.5, Math.abs(line || r.mean) * 0.4), pos = Math.max(4, Math.min(96, 50 + (r.mean - (line ?? r.mean)) / span * 46));
  // last 10 games against this line
  let dots = '', hit = '';
  try { const logs = logAll(APP.sport, r.playerId, r.market); if (logs?.length && line != null) { const l10 = logs.slice(0, 10).reverse();
    const w = l10.filter(gm => gm.v !== line), o = w.filter(gm => gm.v > line).length, h = L.side === 'O' ? o : w.length - o;
    dots = l10.map(gm => `<i class="${gm.v === line ? 'push' : (gm.v > line) === (L.side === 'O') ? 'w' : 'l'}" title="${gm.v}"></i>`).join(''); hit = `${h}/${w.length}`; } } catch {}
  const open = APP.whyOpen.has(r.id), edit = PF_EDIT.has(r.id);
  return `<div class="pf-row t-${tier.k} ${top ? 'top' : ''}" data-pfrow="${esc(r.id)}">
    <div class="pf-who">${top ? `<span class="pf-flame">🔥 Best in game</span>` : ''}<div class="pf-name">${esc(r.name)}${r.status !== 'verified' ? ` <span class="badge s-${r.status}">${r.status[0].toUpperCase()}</span>` : ''}</div>
      <div class="pf-sub">${esc(r.team)} · ${esc(r.slot)} · <b>${esc(r.label)}</b></div></div>
    <div class="pf-proj"><div class="pf-nums"><span class="pf-big">${r.mean.toFixed(1)}</span><span class="pf-vs">vs</span><span class="pf-line">${line ?? '—'}</span>${bk?.line != null ? `<span class="sb-vtag">${bk.auto ? 'VEGAS' : 'YOURS'}</span>` : '<span class="pf-mtag">model</span>'}</div>
      <div class="pf-gauge"><span class="pf-gl"></span><span class="pf-gp ${r.mean >= (line ?? r.mean) ? 'up' : 'dn'}" style="left:${pos.toFixed(1)}%"></span></div></div>
    <div class="pf-pick"><span class="pf-pill ${tier.k}">${L.side === 'O' ? 'OVER' : 'UNDER'} ${pct(L.p, 0)}</span><span class="pf-tier2">${tier.t}</span></div>
    <div class="pf-price">${price ? `<b class="mono">${fmtOdds(price)}</b><span>${esc(book || 'book')}</span>` : '<span class="muted">no price yet</span>'}${bookSide != null ? `<span>Books ${pct(bookSide, 0)}</span>` : ''}</div>
    <div class="pf-ev ${ev == null ? '' : ev > 0 ? 'up' : 'dn'}">${ev == null ? '<span class="muted">—</span>' : `${ev > 0 ? '+' : ''}${(ev * 100).toFixed(1)}%`}<span>EV</span></div>
    <div class="pf-hit">${dots ? `<div class="pf-dots">${dots}</div><span>L10 ${hit}</span>` : '<span class="muted">no logs</span>'}</div>
    <div class="pf-btns"><button type="button" class="pf-ib ${open ? 'on' : ''}" data-pfwhy="${esc(r.id)}" title="Why the model thinks this">Why</button><button type="button" class="pf-ib ${edit ? 'on' : ''}" data-pfedit="${esc(r.id)}" title="Type your own line / prices">✎</button></div>
    ${edit ? `<div class="pf-edit"><label>Line<input type="number" step="0.5" class="mono" data-pb="${esc(r.id)}" data-f="line" value="${bk?.line ?? ''}" placeholder="${r.fair.toFixed(1)}"></label><label>Over<input type="number" step="5" class="mono" data-pb="${esc(r.id)}" data-f="over" value="${bk?.over ?? ''}" placeholder="−110"></label><label>Under<input type="number" step="5" class="mono" data-pb="${esc(r.id)}" data-f="under" value="${bk?.under ?? ''}" placeholder="−110"></label><span class="xs muted">Model fair line ${r.fair.toFixed(1)} · fair odds O ${fmtOdds(toAmerican(x.p.over / Math.max(1e-9, x.p.over + x.p.under)))} / U ${fmtOdds(toAmerican(x.p.under / Math.max(1e-9, x.p.over + x.p.under)))}</span></div>` : ''}
    ${open ? `<div class="pf-whybox">${whyHtml(r.id)}</div>` : ''}
  </div>`;
}
const PF_EDIT = new Set();
// anytime-TD card: model chance vs the books' price (one-sided), value, recent TDs
function pfCardTd(r) {
  const x = propEval(r), top = PF_HL?.best.has(r.id), o = x.bk?.yes ?? null, ev = x.evO, tier = pfTierRow(r, r.prob, ev), pB = x.bk?.pBooks ?? null;
  let dots = '', hit = '';
  try { const lg = logAll(APP.sport, r.playerId, r.market); if (lg?.length) { const l10 = lg.slice(0, 10).reverse(); dots = l10.map(g => `<i class="${g.v > 0.5 ? 'w' : 'l'}" title="${g.v > 0.5 ? 'TD' : 'no TD'}"></i>`).join(''); hit = `${l10.filter(g => g.v > 0.5).length}/${l10.length}`; } } catch {}
  const open = APP.whyOpen.has(r.id), edit = PF_EDIT.has(r.id), w = Math.max(3, Math.min(100, r.prob * 100));
  return `<div class="pf-row t-${tier.k} ${top ? 'top' : ''}" data-pfrow="${esc(r.id)}">
    <div class="pf-who">${top ? `<span class="pf-flame">🔥 Likeliest TD in game</span>` : ''}<div class="pf-name">${esc(r.name)}${r.status !== 'verified' ? ` <span class="badge s-${r.status}">${r.status[0].toUpperCase()}</span>` : ''}</div>
      <div class="pf-sub">${esc(r.team)} · ${esc(r.slot)} · <b>Anytime TD</b></div></div>
    <div class="pf-proj"><div class="pf-nums"><span class="pf-big">${pct(r.prob, 0)}</span><span class="pf-vs">to score</span><span class="pf-mtag">fair ${fmtOdds(toAmerican(r.prob))}</span></div>
      <div class="pf-gauge pf-tdbar"><span class="pf-tdfill" style="width:${w.toFixed(0)}%"></span>${pB != null ? `<span class="pf-gl" style="left:${Math.min(99, pB * 100).toFixed(0)}%" title="books ${pct(pB, 0)}"></span>` : ''}</div></div>
    <div class="pf-pick"><span class="pf-pill ${tier.k}">YES ${pct(r.prob, 0)}</span><span class="pf-tier2">${tier.t}</span></div>
    <div class="pf-price">${o ? `<b class="mono">${fmtOdds(o)}</b><span>${esc(x.bk.book || 'your price')}${x.bk.nBooks ? ` · best of ${x.bk.nBooks}` : ''}</span>` : '<span class="muted">no price yet</span>'}${pB != null ? `<span>Books ${pct(pB, 0)}</span>` : ''}</div>
    <div class="pf-ev ${ev == null ? '' : ev > 0 ? 'up' : 'dn'}">${ev == null ? '<span class="muted">—</span>' : `${ev > 0 ? '+' : ''}${(ev * 100).toFixed(1)}%`}<span>EV</span></div>
    <div class="pf-hit">${dots ? `<div class="pf-dots">${dots}</div><span>TD in ${hit}</span>` : '<span class="muted">no logs</span>'}</div>
    <div class="pf-btns"><button type="button" class="pf-ib ${open ? 'on' : ''}" data-pfwhy="${esc(r.id)}" title="Why the model thinks this">Why</button><button type="button" class="pf-ib ${edit ? 'on' : ''}" data-pfedit="${esc(r.id)}" title="Type your own price">✎</button></div>
    ${edit ? `<div class="pf-edit"><label>Yes price<input type="number" step="5" class="mono" data-td="${esc(r.id)}" value="${o ?? ''}" placeholder="+150"></label><span class="xs muted">Model fair price ${fmtOdds(toAmerican(r.prob))}${o ? ` · edge ${((r.prob - implied(o)) * 100).toFixed(1)} pts` : ''}</span></div>` : ''}
    ${open ? `<div class="pf-whybox">${whyHtml(r.id)}</div>` : ''}
  </div>`;
}
const regionCount = () => STORE.ol.books === 'sharp' ? 1 : STORE.ol.books.split(',').length;

function computeOutliers() {
  if (OL_SPORTS[APP.sport] && SPORTS[APP.sport].props) { try { refreshAllSims(); } catch {} }
  const rows = [];
  const modelIndex = new Map();
  const loose = new Map(), addLoose = (k, r) => loose.set(k, loose.has(k) && loose.get(k)?.playerId !== r.playerId ? null : r);
  const parts = n => { const w = normName(n).split(' ').filter(Boolean); return { first: w[0] || '', last: w[w.length - 1] || '' }; };
  for (const sim of APP.simCache.values()) for (const r of [...(sim.players || []), ...(sim.players?.derived || [])]) {
    modelIndex.set(`${normName(r.name)}|${r.market}`, r);
    const { first, last } = parts(r.name); addLoose(`${first[0]}|${last}|${r.market}`, r); addLoose(`${last}|${r.market}`, r);
  }
  const findModel = (name, market) => { if (!market) return null; const ex = modelIndex.get(`${normName(name)}|${market}`); if (ex) return ex; const { first, last } = parts(name); return loose.get(`${first[0]}|${last}|${market}`) || loose.get(`${last}|${market}`) || null; };
  for (const { sport, ev, data, t: fetchedAt } of OL.data.values()) {
    const label = `${shortTeam(ev.away_team)} @ ${shortTeam(ev.home_team)}`;
    for (const g of buildGroups(data, sport).values()) {
      const books = new Set(g.quotes.map(q => q.book));
      if (books.size < STORE.ol.minBooks) continue;
      const model = findModel(g.player, g.meta.model);
      const candidates = new Map();
      for (const q of g.quotes) {
        if (g.meta.dist === 'binary' ? !/^yes$/i.test(q.side) : (q.line === null || !/^(over|under)$/i.test(q.side))) continue;
        const k = `${q.line}|${q.side}`;
        if (!candidates.has(k)) candidates.set(k, []);
        candidates.get(k).push(q);
      }
      for (const qs of candidates.values()) {
        qs.sort((a, b) => payout(b.price) - payout(a.price));
        const mine = STORE.ol.myBooks?.length ? qs.filter(q => STORE.ol.myBooks.includes(q.book)) : qs;
        if (!mine.length) continue;                       // none of your books offers this line
        const top = mine[0];
        const fair = fairAt(g, top.line, top.side, top.book);
        if (!fair || fair.n < STORE.ol.minBooks - 1) continue;
        // staleness: how old is this book's price, and how far behind the other books is it?
        const others = g.quotes.filter(q => q.book !== top.book && q.upd).map(q => q.upd);
        const ageMin = top.upd ? (fetchedAt - top.upd) / 60e3 : null;
        const lagMin = top.upd && others.length ? (median(others) - top.upd) / 60e3 : null;
        let modelP = null;
        if (model) { if (model.binary) modelP = model.prob; else { const pr = probAtLine(model, top.line); modelP = /^over$/i.test(top.side) ? pr.over : pr.under; } }
        const evv = fair.pWin * payout(top.price) - fair.pLose;
        rows.push({ id: '', sport, sportKey: OL_SPORTS[sport].key, eventId: data.id || ev.id, label, start: ev.commence_time, home: ev.home_team, away: ev.away_team,
          player: g.player, market: g.base, mLabel: g.meta.label, side: g.meta.dist === 'binary' ? 'Yes' : (/^over$/i.test(top.side) ? 'O' : 'U'),
          sideRaw: top.side, line: top.line, price: top.price, book: top.title, bookKey: top.book, alt: top.alt,
          pWin: fair.pWin, pLose: fair.pLose, fairOdds: toAmerican(fair.pWin / Math.max(1e-9, fair.pWin + fair.pLose)), ev: evv, nBooks: books.size,
          prices: qs.map(q => ({ book: q.title, price: q.price })), method: fair.method, modelP, pid: model?.playerId || null, mm: g.meta.model || null,
          ageMin, lagMin, stale: (lagMin !== null && lagMin > 10) || (ageMin !== null && ageMin > STORE.ol.maxAge),
          stake: kellyStake(fair.pWin, fair.pLose, top.price) });
      }
    }
  }
  for (const r of rows) r.id = `${r.eventId}|${normName(r.player)}|${r.market}|${r.line}|${r.side}`;
  OL.rows = rows;
}

/* ---------- scanning ---------- */
async function scanOutliers(force = false) {
  if (OL.busy) return;
  if (!OL_TABS.includes(STORE.ol.tab)) { STORE.ol.tab = 'NBA'; save(); renderOutliers(); return; }   // NBA / NFL only: nothing else may spend credits here
  if (!hasOdds()) { $('olStatus').innerHTML = '<span class="amber">Add your Odds API key first.</span>'; return; }
  OL.busy = true; OL.errors = []; $('olScanBtn').disabled = true;
  const tab0 = STORE.ol.tab;
  if (SPORTS[tab0]?.props) {
    try {
      if (APP.sport !== tab0) {   // the model % needs that sport's games, rosters and logs: switch the top sport to it
        $('olStatus').textContent = `Loading the ${spLabel(tab0)} model (games, rosters, game logs) so the cards get a model %…`;
        APP.sport = tab0; APP.eventId = null; APP.simCache.clear(); renderChrome();
        await syncSport(false, true);
      }
      $('olStatus').textContent = `Loading ${spLabel(tab0)} rosters and game logs…`;
      await preloadSlate();
    } catch (e) { logReq('outliers model', 'error', e.message); }
  }
  const cache = olCacheLoad(), now = Date.now();
  const bk = STORE.ol.books;
  try {
    const tab = STORE.ol.tab;
    OL.events = []; const l0 = OLQ.live, h0 = OLQ.hits;
    for (const sport of [tab]) {
      $('olStatus').textContent = `Loading ${sport} games…`;
      for (const e of await olOddsGet(`${OL_SPORTS[sport].key}/events`, {}, force ? 120 : 600)) {
        const t = new Date(e.commence_time).getTime();
        if (t > now && t < now + OL_SPORTS[sport].days * 864e5) OL.events.push({ sport, ev: e });
      }
    }
    let done = 0;
    const queue = [...OL.events];
    const worker = async () => {
      while (queue.length) {
        const { sport, ev } = queue.shift();
        const mk = olMarketsFor(sport).join(',');
        const c = cache[ev.id];
        if (!force && c && c.mk === mk && c.bk === bk && now - c.t < ttlMin(sport) * 60e3) {
          OL.data.set(ev.id, { sport, ev, data: { ...c.data, id: ev.id }, t: c.t, mk: c.mk });
        } else {
          try {
            const data = await olOddsGet(`${OL_SPORTS[sport].key}/events/${ev.id}/odds`, { ...bookParams(), markets: mk, oddsFormat: 'american' }, force ? 60 : Math.max(60, Math.min(1800, ttlMin(sport) * 60)));
            const t = Date.now();
            OL.data.set(ev.id, { sport, ev, data: { ...data, id: ev.id }, t, mk });
            cache[ev.id] = { t, mk, bk, data };
          } catch (e) { OL.errors.push(`${shortTeam(ev.away_team)} @ ${shortTeam(ev.home_team)}: ${e.message}`); if (/401|429/.test(e.message)) queue.length = 0; }
        }
        $('olStatus').textContent = `Loading props ${++done}/${OL.events.length}…`;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const live = new Set(OL.events.map(x => x.ev.id));
    for (const [k, v] of [...OL.data.entries()]) if (v.sport === tab && !live.has(k)) OL.data.delete(k);   // other tabs keep their results
    OL.scanAt[tab] = Date.now(); OL.nEvents[tab] = OL.events.length; OL.callStat = { live: OLQ.live - l0, shared: OLQ.hits - h0 };
    olCacheSave(cache);
  } catch (e) { OL.errors.push(e.message); }
  finally { OL.busy = false; $('olScanBtn').disabled = false; }
  computeOutliers();
  renderOutliers();
}

/* ---------- render: outliers ---------- */
const OL_BOOK_NAMES = { draftkings: 'DraftKings', fanduel: 'FanDuel', betmgm: 'BetMGM', williamhill_us: 'Caesars', espnbet: 'ESPN BET', fanatics: 'Fanatics', betrivers: 'BetRivers', bovada: 'Bovada', betonlineag: 'BetOnline', pinnacle: 'Pinnacle' };
function olBookChips() {
  const seen = new Map(Object.entries(OL_BOOK_NAMES));
  for (const { data } of OL.data.values()) for (const b of data?.bookmakers || []) if (b.key && !seen.has(b.key)) seen.set(b.key, b.title || b.key);
  const mine = STORE.ol.myBooks || [];
  return `<button type="button" class="pf-chip ${!mine.length ? 'on' : ''}" data-olbook="">All books</button>${[...seen].map(([k, t]) => `<button type="button" class="pf-chip ${mine.includes(k) ? 'on' : ''}" data-olbook="${esc(k)}">${esc(t)}</button>`).join('')}`;
}
function renderOutliersControls() {
  const o = STORE.ol;
  $('olBookChips').innerHTML = olBookChips();
  $('olKey').value = o.key;
  renderServerPanel();
  document.querySelectorAll('#olTabs [data-oltab]').forEach(b => b.classList.toggle('on', b.dataset.oltab === o.tab || (b.dataset.oltab === 'SOC' && isSoc(o.tab))));
  $('olSocLeague').classList.toggle('hidden', !isSoc(o.tab)); if (isSoc(o.tab)) $('olSocLeague').value = o.tab;
  for (const sp of Object.keys(OL_SPORTS)) {
    const el = document.querySelector(`[data-olcount="${sp}"]`); if (!el) continue;
    const n = OL.rows.filter(r => r.sport === sp && r.price >= o.min && r.price <= o.max && r.ev * 100 >= o.minEV && r.nBooks >= o.minBooks && !(o.hideStale && r.stale) && olHitOK(r) && olSideOK(r)).length;
    el.textContent = OL.scanAt[sp] ? `· ${n} · ${new Date(OL.scanAt[sp]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
  }
  $('olScanBtn').textContent = `Scan ${spLabel(o.tab)}`;
  $('olAlt').checked = o.alt; $('olBooks').value = o.books; $('olHideStale').checked = o.hideStale; $('olGameLines').checked = o.gameLines !== false;
  for (const [id, k] of [['olMin', 'min'], ['olMax', 'max'], ['olMinEV', 'minEV'], ['olMinBooks', 'minBooks'], ['olTtl', 'ttl'], ['olMaxAge', 'maxAge']]) $(id).value = o[k];
  $('olSort').value = o.sort || 'ev'; $('olSide').value = o.side || 'all';
  $('olMinHit').value = o.minHit || 0; $('olMinHitVal').textContent = o.minHit ? `${o.minHit}%+` : 'off';
  $('olSearch').value = o.q;
  const per = Math.round(olMarketsFor(o.tab).length * regionCount());
  const games = OL.nEvents[o.tab] || 0;
  $('olCost').textContent = `≈ ${per} credits per game${games ? ` · ${games} games ≈ ${per * games} credits` : ''} (games cached under ${o.ttl} min are free)${OL.credits !== null ? ` · ${OL.credits} credits left` : ''}`;
}
const tracked = id => STORE.bets.some(b => b.src === id);
// last-10 hit rate of this exact bet (side + line) from the player's ESPN game log
function olHit(r) {
  if (!r.mm) return null;
  // player id: the model's match, else the ESPN roster (only uses a game log that's already loaded)
  let pid = r.pid;
  if (!pid) { const P = fsResolver([...REG.players.values()].filter(p => p.sport === r.sport).map(p => ({ name: p.playerName, value: p })))(r.player); pid = P?.playerId; }
  if (!pid) return null;
  const all = logAll(r.sport, pid, r.mm); if (!all?.length) return null;
  const xs = all.slice(0, 10).map(g => g.v);
  // yes/no props: double-double = 2nd-best of PTS/REB/AST is 10+; anytime TD etc. = the stat is 1+
  const win = v => r.side === 'Yes' ? (r.mm === 'nba_dd' ? v >= 10 : v > 0) : r.side === 'O' ? v > r.line : v < r.line;
  const graded = xs.filter(v => r.side === 'Yes' || v !== r.line);      // whole-number lines: pushes don't count
  return graded.length ? { hits: graded.filter(win).length, n: graded.length, rate: graded.filter(win).length / graded.length } : null;
}
// sort key for outlier cards (missing values go last)
const olSortVal = (r, k) => k === 'model' ? r.modelP : k === 'fair' ? (r.pWin / Math.max(1e-9, r.pWin + (r.pLose ?? 1 - r.pWin))) : k === 'hit' ? olHit(r)?.rate ?? null : r.ev;
const olSortFn = k => (a, b) => { const x = olSortVal(a, k), y = olSortVal(b, k); return (y ?? -Infinity) - (x ?? -Infinity) || b.ev - a.ev; };
const olSideOK = r => STORE.ol.side === 'all' || (STORE.ol.side === 'O' ? r.side !== 'U' : r.side === 'U');
const olHitOK = r => !STORE.ol.minHit || ((h => h !== null && h.rate * 100 >= STORE.ol.minHit - 1e-9)(olHit(r)));
function renderOutliers() {
  renderOutliersControls();
  renderGLO();
  const o = STORE.ol, q = normName(o.q);
  const mk = $('olMarket'), prevM = mk.value;
  const markets = [...new Map(OL.rows.filter(r => r.sport === o.tab).map(r => [r.market, r.mLabel])).entries()];
  mk.innerHTML = `<option value="">All markets</option>${markets.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}`;
  mk.value = markets.some(([k]) => k === prevM) ? prevM : '';
  const base = OL.rows.filter(r => r.sport === o.tab && r.price >= o.min && r.price <= o.max && r.ev * 100 >= o.minEV && r.nBooks >= o.minBooks && olHitOK(r) && olSideOK(r) &&
      (!mk.value || r.market === mk.value) && (!q || normName(r.player).includes(q) || normName(r.label).includes(q)));
  const hiddenStale = o.hideStale ? base.filter(r => r.stale).length : 0;
  const rows = base.filter(r => !(o.hideStale && r.stale)).sort(olSortFn(o.sort || 'ev')).slice(0, 250);
  const errs = OL.errors.length ? `<div class="banner bad">${OL.errors.map(esc).join('<br>')}</div>` : '';
  const nG = [...OL.data.values()].filter(v => v.sport === o.tab).length;
  const cs = OL.callStat && OL.scanAt[o.tab] ? ` · last scan: ${OL.callStat.live} paid request${OL.callStat.live === 1 ? '' : 's'}${OL.callStat.shared ? `, ${OL.callStat.shared} from cache (free)` : ''}` : '';
  $('olStatus').innerHTML = nG
    ? `${spLabel(o.tab)}: ${nG} games · ${OL.rows.filter(r => r.sport === o.tab).length} prices checked · <b class="green">${rows.length} outliers</b>${o.myBooks?.length ? ` at ${o.myBooks.map(k => esc(OL_BOOK_NAMES[k] || k)).join(', ')}` : ''}${hiddenStale ? ` · ${hiddenStale} stale hidden` : ''}<span class="muted">${cs}</span>${o.minHit && o.tab !== APP.sport && !OL.rows.some(r => r.sport === o.tab && olHit(r)) ? `<div class="amber">Hit rates need ${o.tab} game logs: pick ${o.tab} at the top of the page once, then come back.</div>` : ''}`
    : (hasOdds() ? `Press Scan ${spLabel(o.tab)} to load ${spLabel(o.tab)} props.${o.tab === 'CBB' ? ' NCAAB props are priced against the other books only (no college player model).' : ''} Other tabs aren't touched.` : '<span class="amber">Add your Odds API key to start.</span>');
  if (!rows.length) { $('olBody').innerHTML = errs + (nG ? `<div class="inset xs muted">No outliers match${o.myBooks?.length ? ` at ${o.myBooks.map(k => esc(OL_BOOK_NAMES[k] || k)).join(', ')}` : ''}. Try a lower minimum EV, a wider odds range${o.myBooks?.length ? ' or more books' : ''}.</div>` : ''); return; }
  const chartRow = OL.chart ? OL.rows.find(r => r.id === OL.chart) : null, chartX = chartRow ? paFromOutlier(chartRow) : null;
  PA.cw = $('olBody').clientWidth || 600;
  const chartBox = chartRow ? `<div class="inset pa-detail-box ol-inline">${chartX && chartX.r ? paDetail(chartX) : chartX?.loading ? `<div class="xs muted">Loading ${esc(chartRow.player)}'s game log from ESPN…</div>` : `<div class="xs muted">Couldn't find ${esc(chartRow.player)} on a loaded ${esc(chartRow.sport)} roster yet (scan with ${esc(chartRow.sport)} picked at the top).</div>`}<div style="text-align:right;margin-top:.3rem"><button type="button" class="xs" data-olchartclose>Close ✕</button></div></div>` : '';
  const anBox = AN.open && rows.some(r => r.id === AN.open) ? `<div class="inset an-box ol-inline"></div>` : '';
  $('olBody').innerHTML = errs + `<div class="ol-grid">${rows.map(r => {
    const pj = olProj(r), bin = r.side === 'Yes';
    const projHtml = !pj ? '' : `<div class="ol-proj"><span class="muted">📊 Model proj</span>${!bin && pj.mean !== null ? ` <b class="mono sky">${fmtN(Math.round(pj.mean * 10) / 10)}</b> <span class="mono ${(r.side === 'U' ? pj.mean < r.line : pj.mean > r.line) ? 'green' : 'rose'}">(${pj.mean - r.line > 0 ? '+' : ''}${(pj.mean - r.line).toFixed(1)} vs ${r.line})</span>` : bin && pj.binP !== null ? ` <b class="mono sky">${pct(pj.binP)}</b>` : ''}
      ${pj.stats.length ? `<div class="ol-proj-line">${pj.stats.map(x => `<span class="${(OL_PROJ_REL[r.mm] || [r.mm]).includes(x.m) ? 'on' : ''}"><i>${x.lab}</i>${fmtN(Math.round(x.v * 10) / 10)}</span>`).join('')}${pj.mins ? `<span><i>MIN</i>${Math.round(pj.mins)}</span>` : ''}</div>` : ''}</div>`;
    const when = new Date(r.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const sus = r.ev > 0.5;
    const age = r.ageMin === null ? '' : ` · updated ${r.ageMin < 1 ? '<1' : Math.round(r.ageMin)}m ago`;
    return `<div class="ol-card">
      <div class="row between xs"><span><b>${spIcon(r.sport)} ${esc(r.label)}</b> <span class="muted">${when}</span></span>
        <span class="badge ${sus ? 's-questionable' : r.ev < 0 ? 's-unverified' : 's-verified'} mono">${r.ev >= 0 ? '+' : ''}${(r.ev * 100).toFixed(1)}%</span></div>
      <div class="row between" style="margin-top:.5rem">
        <div><div class="b">${esc(r.player)}</div><div class="xs muted">${r.side === 'Yes' ? '' : r.side + ' ' + r.line + ' '}${esc(r.mLabel)}${r.alt ? ' · alt' : ''}</div></div>
        <div class="xl xb mono green">${fmtOdds(r.price)}</div>
      </div>
      ${olProjHtml(r) || projHtml}
      ${(h => h ? `<div class="xs" style="margin-top:.4rem">🎯 Hit <b class="mono ${h.rate >= 0.6 ? 'green' : h.rate <= 0.4 ? 'rose' : ''}">${h.hits}/${h.n} (${Math.round(h.rate * 100)}%)</b> <span class="muted">${r.mm === 'nba_dd' ? `double-doubles in his last ${h.n} games` : r.side === 'Yes' ? `last ${h.n} games` : `last ${h.n} games at this line`}</span></div>` : '')(olHit(r))}
      <div class="xs" style="margin-top:.4rem">📗 <b>${esc(r.book)}</b> · fair ${fmtOdds(r.fairOdds)} (${pct(r.pWin)}) · ${r.nBooks} books${age}</div>
      <div class="row between xs" style="margin-top:.4rem">
        <span>${r.modelP !== null ? `<span class="sky">Model ${pct(r.modelP)}</span> · ` : ''}Stake <b class="mono">$${r.stake}</b></span>
        <span class="row" style="gap:.35rem">${r.mm && (r.side !== 'Yes' || r.mm === 'nba_dd') ? `<button type="button" class="xs ${OL.chart === r.id ? 'on' : ''}" data-olchart="${esc(r.id)}">📈 Chart</button>` : ''}${anOK(r) ? `<button type="button" class="xs ${AN.open === r.id ? 'on' : ''}" data-olan="${esc(r.id)}">🔍 Analyze</button>` : ''}</span>
      </div>
      ${r.stale ? `<div class="xs amber" style="margin-top:.3rem">⚠ Possibly stale: ${r.lagMin !== null && r.lagMin > 10 ? `this book updated ${Math.round(r.lagMin)} min before the others` : `price is ${Math.round(r.ageMin)} min old`}.</div>` : ''}
      ${sus ? '<div class="xs amber" style="margin-top:.3rem">Unusually large edge: often a stale or wrong line that books limit or void.</div>' : ''}
      <details class="xs" style="margin-top:.4rem"><summary class="muted">All books at this line ▾</summary>
        <div style="margin-top:.35rem">${r.prices.map(p => `<span class="badge s-unverified mono" style="margin:0 .25rem .25rem 0">${esc(p.book)} ${fmtOdds(p.price)}</span>`).join('')}</div>
        <div class="muted" style="margin-top:.25rem">Fair price from: ${esc(r.method)}</div>
      </details>
    </div>${r.id === AN.open ? anBox : ''}${r.id === OL.chart ? chartBox : ''}`;
  }).join('')}</div>`;
  if (anBox) anPaint();
}

/* =====================================================================
   MONEYLINE & SPREAD OUTLIERS (own section on the Prop outliers page)
   Same idea as the props: each book's price vs the no-vig consensus of the OTHER books
   (sharp-weighted median, Pinnacle counts more). Spreads only compare books at the same number.
   Data = the 10-book game-line download (3 credits per sport; free when the background
   job's snapshot is fresh or the app already downloaded it in the last 30 min).
   ===================================================================== */
STORE.glo = { tab: 'NBA', ml: true, sp: true, tot: true, minEV: 2, sort: 'ev', side: 'all', ...(STORE.glo || {}) };
if (!OL_TABS.includes(STORE.glo.tab)) STORE.glo.tab = 'NBA';
const GLO = { rows: [], busy: false, msg: {}, err: '' };
async function glFetch(sport, force = false) {
  let c = GL.data[sport];
  if (!c) { try { c = JSON.parse(localStorage.getItem(GL_CACHE_KEY) || '{}')[sport] || null; if (c) GL.data[sport] = c; } catch {} }
  const sv = await serverLines(sport);
  if (sv?.length) { const last = sv[sv.length - 1]; if (!c || last.t > c.t) c = GL.data[sport] = { t: last.t, list: last.list, server: true }; }
  if (hasOdds() && (force || !c || Date.now() - c.t > glTtl(sport))) {
    const list = await olOddsGet(`${GL_KEYS[sport]}/odds`, { bookmakers: SHARP_SET, markets: isSoc(sport) || BOOKS_ONLY[sport] ? 'h2h,totals' : 'h2h,spreads,totals', oddsFormat: 'american' }, force ? 60 : 600);
    c = GL.data[sport] = { t: Date.now(), list };
  }
  if (c) try { const all = JSON.parse(localStorage.getItem(GL_CACHE_KEY) || '{}'); all[sport] = c; localStorage.setItem(GL_CACHE_KEY, JSON.stringify(all)); } catch {}
  return c;
}
function gloCompute(sport, c) {
  const rows = [], minBooks = Math.max(2, STORE.ol.minBooks), now = Date.now();
  const regs = [...REG.events.values()].filter(e => e.sport === sport && e.state === 'pre');
  for (const oe of c.list || []) {
    if (Date.parse(oe.commence_time) <= now) continue;
    const H = oe.home_team, A = oe.away_team;
    let reg = null, swap = false;
    for (const e of regs) { const m = glMatch(e, [oe]); if (m) { reg = e; swap = m.swap; break; } }
    const sim = reg ? APP.simCache.get(`${sport}:${reg.eventId}`) : null;
    const ml = [], sp = [], tot = [];
    for (const bm of oe.bookmakers || []) for (const mk of bm.markets || []) {
      if (mk.key === 'totals') {
        const ov = (mk.outcomes || []).find(x => /^over$/i.test(x.name)), un = (mk.outcomes || []).find(x => /^under$/i.test(x.name));
        if (ov && un && Number.isFinite(+ov.point) && +ov.point === +un.point) tot.push({ book: bm.key, title: bm.title, h: +ov.price, a: +un.price, pt: +ov.point, upd: Date.parse(mk.last_update || bm.last_update) || null });
        continue;
      }
      const h = (mk.outcomes || []).find(x => x.name === H), a = (mk.outcomes || []).find(x => x.name === A);
      if (!h || !a) continue;
      const q = { book: bm.key, title: bm.title, h: +h.price, a: +a.price, upd: Date.parse(mk.last_update || bm.last_update) || null };
      const dr = (mk.outcomes || []).find(x => /^draw$/i.test(x.name)); if (dr) q.d = +dr.price;
      if (mk.key === 'h2h') ml.push(q);
      if (mk.key === 'spreads' && Number.isFinite(+h.point) && +h.point === -a.point) sp.push({ ...q, pt: +h.point });
    }
    const three = Boolean(SPORTS[sport]?.draws);
    const groups = [{ kind: 'Moneyline', pt: null, qs: three ? ml.filter(q => q.d) : ml, three }, ...[...new Set(sp.map(x => x.pt))].map(pt => ({ kind: MARKET_NAMES[sport][0], pt, qs: sp.filter(x => x.pt === pt) })),
      ...[...new Set(tot.map(x => x.pt))].map(pt => ({ kind: MARKET_NAMES[sport][1], pt, qs: tot.filter(x => x.pt === pt), total: true }))];
    for (const { kind, pt, qs, total, three: is3 } of groups) {
      if (qs.length < minBooks) continue;
      if (total && Math.abs(pt * 2 - Math.round(pt * 2)) > 1e-9) continue;          // quarter-goal (Asian) totals settle in halves: skip
      for (const side of total ? ['over', 'under'] : is3 ? ['home', 'draw', 'away'] : ['home', 'away']) {
        const k = side === 'draw' ? 'd' : side === 'home' || side === 'over' ? 'h' : 'a', top = [...qs].sort((x, y) => payout(y[k]) - payout(x[k]))[0];
        const others = qs.filter(q => q.book !== top.book);
        // 3-way (soccer): no-vig share of home/draw/away per book; 2-way: the usual pair
        const share = q => { if (!is3) return k === 'h' ? devig(q.h, q.a) : 1 - devig(q.h, q.a); const h = implied(q.h), a = implied(q.a), d = implied(q.d); return { h, a, d }[k] / (h + a + d); };
        const p = wMedian(others.map(share), others.map(q => bookW(q.book)));
        if (p === null || !Number.isFinite(p)) continue;
        const price = top[k], ev = p * payout(price) - (1 - p);
        const team = total ? '' : side === 'draw' ? 'Draw' : side === 'home' ? H : A, line = pt === null ? null : total ? pt : side === 'home' ? pt : -pt;
        // model %: moneyline always; spread only when the model ran at this exact number
        const espnSide = !reg ? null : total || side === 'draw' ? side : (side === 'home') !== swap ? 'home' : 'away';
        let modelP = null;
        if (sim && espnSide) {
          if (total) { const Lt = sim.P?.lines?.total; if (Lt === pt) modelP = side === 'over' ? sim.pOver : sim.pUnder; }
          else if (pt === null) modelP = espnSide === 'draw' ? sim.pDraw : espnSide === 'home' ? sim.pHome : sim.pAway;
          else { const Ls = sim.P?.lines?.spread, espnHomeLine = espnSide === 'home' ? line : -line; if (Ls !== null && Ls !== undefined && Ls === espnHomeLine) modelP = espnSide === 'home' ? sim.pHomeCover : sim.pAwayCover; }
        }
        const othersUpd = others.filter(q => q.upd).map(q => q.upd);
        const ageMin = top.upd ? (c.t - top.upd) / 60e3 : null, lagMin = top.upd && othersUpd.length ? (median(othersUpd) - top.upd) / 60e3 : null;
        rows.push({ id: `gl|${sport}|${oe.id}|${kind}|${side}|${line}`, sport, oeId: oe.id, reg, espnSide, label: `${shortTeam(A)} @ ${shortTeam(H)}`, start: oe.commence_time,
          kind, team, side, line, pick: total ? `${side === 'over' ? 'Over' : 'Under'} ${pt}` : side === 'draw' ? 'Draw' : line === null ? `${team} ML` : `${team} ${signed(line, 1)}`, total: Boolean(total), price, book: top.title, bookKey: top.book, p, ev, nBooks: qs.length, modelP,
          prices: [...qs].sort((x, y) => payout(y[k]) - payout(x[k])).map(q => ({ book: q.title, price: q[k] })),
          ageMin, lagMin, stale: (lagMin !== null && lagMin > 10) || (ageMin !== null && ageMin > STORE.ol.maxAge), stake: kellyStake(p, 1 - p, price) });
      }
    }
  }
  return rows;
}
const GLO_OFF = true;   // the moneyline / spread / total outliers section is removed: it never fetches
async function gloScan(force = false) {
  if (GLO_OFF) return;
  const sport = STORE.glo.tab; if (GLO.busy) return;
  if (!OL_TABS.includes(sport)) { STORE.glo.tab = 'NBA'; save(); renderGLO(); return; }   // NBA / NFL only
  if (!hasOdds() && !SERVER.on) { GLO.err = 'Add your Odds API key (or turn on the background job) first.'; renderGLO(); return; }   // (CBA via API-Sports needs the server too)
  GLO.busy = true; GLO.err = ''; renderGLO();
  try {
    let c = null;
    if (BOOKS_ONLY[sport]) {
      const k = hasOdds() && !BOOKS_ONLY[sport].apsOnly ? await booksOnlyKey(sport).catch(() => ({ key: null, bball: [] })) : { key: null, bball: [] };
      if (!k.key) {
        if (!SERVER.aps && BOOKS_ONLY[sport].apsOnly) throw new Error(`${BOOKS_ONLY[sport].name} odds come from API-Sports: add APISPORTS_KEY in Netlify (and use the GitHub deploy).`);
        if (!SERVER.aps) throw new Error(`The Odds API doesn't carry the ${BOOKS_ONLY[sport].name}${k.bball?.length ? ` (its basketball leagues: ${k.bball.join(', ')})` : ''}. ${SERVER.on ? 'Add APISPORTS_KEY in Netlify (then redeploy) to use API-Sports for these odds.' : 'These odds come from API-Sports through the background server, which needs the GitHub deploy.'}`);
        const cc = GL.data[sport];
        if (!force && cc?.src === 'API-Sports' && Date.now() - cc.t < 30 * 60e3) c = cc;
        else { const r = await apsLeagues(sport, force); c = GL.data[sport] = { t: Date.now(), list: r.list, src: 'API-Sports', note: `${r.name} ${r.season}`, dbg: r.dbg }; }
      } else if (!k.active) throw new Error(`The odds feed lists ${k.title} but it's out of season right now (no games posted).`);
    }
    if (!c) c = await glFetch(sport, force);
    if (!c) throw new Error('No game lines available yet.');
    GLO.rows = GLO.rows.filter(r => r.sport !== sport).concat(gloCompute(sport, c));
    GLO.msg[sport] = { t: c.t, server: c.server, src: c.src, dbg: c.dbg, n: (c.list || []).filter(e => Date.parse(e.commence_time) > Date.now()).length };
  } catch (e) { GLO.err = e.message; }
  GLO.busy = false; renderGLO();
}
function trackGLO(id) {
  const r = GLO.rows.find(x => x.id === id); if (!r || tracked(id)) return;
  if (!r.reg) { GLO.err = BOOKS_ONLY[r.sport] ? `${BOOKS_ONLY[r.sport].name} games have no ESPN data, so they can't be tracked and graded automatically.` : 'Could not match this game to ESPN, so it can\'t be graded automatically. Track it by hand.'; renderGLO(); return; }
  const ev = r.reg, mkt = r.kind === 'Moneyline' ? 'Moneyline' : r.total ? MARKET_NAMES[r.sport][1] : MARKET_NAMES[r.sport][0];
  STORE.bets.unshift({ id: newBetId(), src: id, kind: 'game', sport: r.sport, eventId: ev.eventId, label: `${ev.awayAbbr} @ ${ev.homeAbbr}`, start: ev.start,
    pick: `${mkt}: ${r.pick}`, mkt, sideKey: r.espnSide, line: r.line, book: r.book, price: r.price, stake: r.stake || 0, pWin: r.p, pLose: 1 - r.p, ev: r.ev,
    placedAt: new Date().toISOString(), status: 'open', close: null });
  save(); renderGLO(); renderTracker();
}
function renderGLO() {
  if (!$('gloBody')) return;
  const g = STORE.glo, o = STORE.ol, sport = g.tab;
  document.querySelectorAll('#gloTabs [data-glotab]').forEach(b => b.classList.toggle('on', b.dataset.glotab === sport || (b.dataset.glotab === 'SOC' && isSoc(sport))));
  $('gloSocLeague').classList.toggle('hidden', !isSoc(sport)); if (isSoc(sport)) $('gloSocLeague').value = sport;
  $('gloSort').value = g.sort || 'ev'; $('gloSide').value = g.side || 'all';
  $('gloML').checked = g.ml; $('gloSP').checked = g.sp; $('gloTOT').checked = g.tot; $('gloMinEV').value = g.minEV;
  $('gloSpLabel').textContent = MARKET_NAMES[sport][0]; $('gloSP').parentElement.style.display = isSoc(sport) || BOOKS_ONLY[sport] ? 'none' : ''; $('gloTotLabel').textContent = `${MARKET_NAMES[sport][1]} (over/under)`;
  $('gloScanBtn').textContent = GLO.busy ? 'Loading…' : `Load ${spLabel(sport)} lines`; $('gloScanBtn').disabled = GLO.busy;
  const m = GLO.msg[sport];
  const base = GLO.rows.filter(r => r.sport === sport && (r.kind === 'Moneyline' ? g.ml : r.total ? g.tot && (g.side === 'all' || r.side === g.side) : g.sp) && r.price >= o.min && r.price <= o.max && r.ev * 100 >= g.minEV);
  const hidden = o.hideStale ? base.filter(r => r.stale).length : 0;
  const sk = g.sort || 'ev', sv = r => sk === 'model' ? r.modelP : sk === 'fair' ? r.p : r.ev;
  const rows = base.filter(r => !(o.hideStale && r.stale)).sort((a, b) => ((sv(b) ?? -Infinity) - (sv(a) ?? -Infinity)) || b.ev - a.ev).slice(0, 120);
  $('gloStatus').innerHTML = (GLO.err ? `<div class="banner bad">${esc(GLO.err)}</div>` : '') + (m
    ? `${spLabel(sport)}: ${m.n} games · lines from ${m.server ? 'the background job' : m.src ? `${m.src} (international books, decimal odds converted)` : 'the books'} at ${hhmm(m.t)}${m.server || m.src ? ' (no Odds API credits used)' : ''} · <b class="green">${rows.length} outliers</b>${hidden ? ` · ${hidden} stale hidden` : ''}`
    : `<span class="muted">Press Load to price ${spLabel(sport)} ${isSoc(sport) || BOOKS_ONLY[sport] ? 'moneylines and over/unders' : `moneylines, ${MARKET_NAMES[sport][0].toLowerCase()}s and totals`}. ${BOOKS_ONLY[sport] ? 'Odds come from API-Sports (the current season needs a paid API-Sports plan); about 3 API-Sports requests per load, cached 30 min.' : `About ${isSoc(sport) ? 2 : 3} credits, or free if the lines were downloaded in the last 30 min.`}</span>`);
  if (m?.dbg && !m.n) { const d = m.dbg; $('gloStatus').innerHTML += `<div class="xs muted" style="margin-top:.3rem">API-Sports check: ${esc(d.league)} season ${esc(d.season)} · ${d.games} games in the schedule, ${d.upcoming} still to play (${d.soon ?? 0} in the next 36 h) · odds posted for ${d.oddsGames} games${d.past != null ? ` (${d.past} already played, ${d.matched - d.past} upcoming, ${d.withLines} with moneyline/over-under)` : ''}${d.past === d.matched && d.matched ? ` · <b>No odds posted yet for upcoming games</b>: API-Sports usually adds them about a day before tip-off${d.nextGame ? ` (next game ${new Date(d.nextGame).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })})` : ''}. Try again later.` : ''}${d.betNames.length ? ` · bet types: ${esc(d.betNames.join(', '))}` : ''}${d.books.length ? ` · books: ${esc(d.books.join(', '))}` : ''}</div>`; }
  if (!m) { $('gloBody').innerHTML = ''; return; }
  if (!rows.length) { $('gloBody').innerHTML = '<div class="inset xs muted">No moneyline, spread or total outliers match. Game lines are sharp, so edges are smaller than props: try Min EV 1%.</div>'; return; }
  $('gloBody').innerHTML = `<div class="ol-grid">${rows.map(r => {
    const when = new Date(r.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const age = r.ageMin === null ? '' : ` · updated ${r.ageMin < 1 ? '<1' : Math.round(r.ageMin)}m ago`, sus = r.ev > 0.15;
    return `<div class="ol-card">
      <div class="row between xs"><span><b>${spIcon(r.sport)} ${esc(r.label)}</b> <span class="muted">${when}</span></span>
        <span class="badge ${sus ? 's-questionable' : 's-verified'} mono">+${(r.ev * 100).toFixed(1)}%</span></div>
      <div class="row between" style="margin-top:.5rem">
        <div><div class="b">${esc(r.pick)}</div><div class="xs muted">${esc(r.kind)}</div></div>
        <div class="xl xb mono green">${fmtOdds(r.price)}</div>
      </div>
      <div class="xs" style="margin-top:.4rem">📗 <b>${esc(r.book)}</b> · fair ${fmtOdds(toAmerican(r.p))} (${pct(r.p)}) · ${r.nBooks} books${age}</div>
      <div class="row between xs" style="margin-top:.4rem">
        <span>${r.modelP !== null && r.modelP !== undefined ? `<span class="sky">Model ${pct(r.modelP)}</span> · ` : ''}Stake <b class="mono">$${r.stake}</b></span>

      </div>
      ${r.stale ? `<div class="xs amber" style="margin-top:.3rem">⚠ Possibly stale: ${r.lagMin !== null && r.lagMin > 10 ? `this book updated ${Math.round(r.lagMin)} min before the others` : `price is ${Math.round(r.ageMin)} min old`}.</div>` : ''}
      ${sus ? '<div class="xs amber" style="margin-top:.3rem">Unusually large edge for a game line: usually a stale price or a wrong team/number. Double-check before betting.</div>' : ''}
      <details class="xs" style="margin-top:.4rem"><summary class="muted">All books ▾</summary>
        <div style="margin-top:.35rem">${r.prices.map(p => `<span class="badge s-unverified mono" style="margin:0 .25rem .25rem 0">${esc(p.book)} ${fmtOdds(p.price)}</span>`).join('')}</div>
        <div class="muted" style="margin-top:.25rem">Fair price: sharp-weighted median of the other ${r.nBooks - 1} books, vig removed${r.line !== null ? `, all at ${r.total ? r.line : esc(r.pick.split(' ').pop())}` : ''}.</div>
      </details>
    </div>`;
  }).join('')}</div>`;
}
// moneyline tool: reload a sport when its lines are older than 10 minutes (the background snapshot or cache answers for free when fresh)
function gloAutoRefresh() { if (GLO_OFF) return; const m = GLO.msg[STORE.glo.tab]; if (!GLO.busy && (hasOdds() || SERVER.on) && (!m || Date.now() - m.t > 10 * 60e3)) gloScan(false); }
function bindGLO() {
  $('gloTabs').addEventListener('click', e => { const b = e.target.closest('[data-glotab]'); if (!b || GLO.busy || !OL_TABS.includes(b.dataset.glotab)) return; STORE.glo.tab = b.dataset.glotab; GLO.err = ''; save(); renderGLO(); gloAutoRefresh(); });
  $('gloScanBtn').addEventListener('click', () => gloScan(false));
  $('gloRefreshBtn').addEventListener('click', () => gloScan(true));
  $('gloML').addEventListener('change', e => { STORE.glo.ml = e.target.checked; save(); renderGLO(); if (GLO.msg[STORE.glo.tab]) gloAutoRefresh(); });
  $('gloSP').addEventListener('change', e => { STORE.glo.sp = e.target.checked; save(); renderGLO(); if (GLO.msg[STORE.glo.tab]) gloAutoRefresh(); });
  $('gloSort').addEventListener('change', e => { STORE.glo.sort = e.target.value; save(); renderGLO(); if (GLO.msg[STORE.glo.tab]) gloAutoRefresh(); });
  $('gloSide').addEventListener('change', e => { STORE.glo.side = e.target.value; save(); renderGLO(); if (GLO.msg[STORE.glo.tab]) gloAutoRefresh(); });
  $('gloTOT').addEventListener('change', e => { STORE.glo.tot = e.target.checked; save(); renderGLO(); if (GLO.msg[STORE.glo.tab]) gloAutoRefresh(); });
  $('gloMinEV').addEventListener('change', e => { const v = num(e.target.value); if (v !== null) STORE.glo.minEV = v; save(); renderGLO(); if (GLO.msg[STORE.glo.tab]) gloAutoRefresh(); });
  $('gloBody').addEventListener('click', e => { const b = e.target.closest('[data-glotrack]'); if (b) trackGLO(b.dataset.glotrack); });
}
const FS_DAYS = { NBA: 2 };
STORE.fs = { minEV: 0, minBooks: 2, onlyPos: false, q: '', ...(STORE.fs || {}) }; STORE.fs.sports = ['NBA'];
const FS = { data: new Map(), rows: [], busy: false, errors: [] };
const FS_CACHE_KEY = 'apexquant.fscache';
// Model (NBA first basket): 75% data (tip-off + first-shot takers) + 25% projection (scoring share).
function fsModelIndex() {
  const idx = new Map();
  for (const sim of APP.simCache.values()) {
    const sp = sim.ev.sport, rows = sim.players || [];
    if (sp === 'NBA') {
      // 75% DATA + 25% PROJECTION.
      // Data: P(team scores first) from the tip-off (jump records) × P(player takes the team's first shot) from recent
      //   play-by-play, among tonight's five starters (official lineup once posted, else the projected five).
      // Projection: P(team scores first) incl. team strength × the player's share of the starters' projected scoring.
      const pts = rows.filter(r => r.market === 'nba_pts');
      const official = REG.pregame[`NBA:${sim.ev.eventId}`]?.starters || {};
      const TS = tipStats(), tip = tipFor(sim.ev, TS);
      for (const side of ['away', 'home']) {
        const abbr = side === 'away' ? sim.ev.awayAbbr : sim.ev.homeAbbr, teamId = side === 'away' ? sim.ev.awayTeamId : sim.ev.homeTeamId;
        const pTipMe = side === 'home' ? tip.pHome : tip.pAway, pWinMe = side === 'home' ? sim.pHome : sim.pAway;
        const pTeamData = pTipMe * tip.rFirst + (1 - pTipMe) * (1 - tip.rFirst);
        const pTeamProj = clamp(pTeamData + 0.1 * (pWinMe - 0.5), 0.2, 0.8);
        const conf = official[String(teamId)];
        let five = new Set((conf || []).map(String));
        if (!five.size) try { five = new Set(buildSlots('NBA', teamId, sim.ev).filter(x => x.player && /^S\d/.test(x.slot)).map(x => String(x.player.playerId))); } catch {}
        const mine = pts.filter(r => r.team === abbr).map(r => ({ r, id: String(r.playerId), start: five.has(String(r.playerId)), w: Math.pow(Math.max(r.mean, 0.5), 1.15) }));
        const st = mine.filter(x => x.start), bn = mine.filter(x => !x.start);
        // projection share
        const Ws = st.reduce((a, x) => a + x.w, 0), Wb = bn.reduce((a, x) => a + x.w, 0), share = st.length ? (bn.length ? 0.94 : 1) : 0;
        const proj = x => st.length ? (x.start ? share * x.w / Ws : (1 - share) * x.w / Wb) : x.w / (Ws + Wb);
        // data share: who took this team's first shot in recent games (+1 smoothing per starter); bench gets its own (rare) count
        const FS = firstShotStats(teamId);
        const benchCnt = Object.entries(FS.cnt).filter(([id]) => !st.some(x => x.id === id)).reduce((a, [, v]) => a + v, 0);
        const Wd = st.reduce((a, x) => a + (FS.cnt[x.id] || 0) + 1, 0) + (bn.length ? benchCnt + 0.5 : 0);
        const data = x => !st.length ? proj(x) : x.start ? ((FS.cnt[x.id] || 0) + 1) / Wd : ((benchCnt + 0.5) / Wd) * (Wb ? x.w / Wb : 0);
        const rank = new Map([...st].sort((a, b) => (FS.cnt[b.id] || 0) - (FS.cnt[a.id] || 0) || b.w - a.w).map((x, i) => [x.id, i + 1]));
        for (const x of mine) {
          const pData = pTeamData * 0.97 * data(x), pProj = pTeamProj * 0.97 * proj(x);
          idx.set(`NBA|${x.r.eventId}|${x.r.name}`, { p: 0.75 * pData + 0.25 * pProj, pData, pProj, team: x.r.team, name: x.r.name, sim,
            lineup: x.start ? (conf ? 'official starter' : 'projected starter') : (st.length ? 'bench' : null),
            rank: rank.get(x.id) || null, shots: FS.cnt[x.id] || 0, games: FS.n });
        }
      }
    }
  }
  return idx;
}
// NBA TIP-OFF: who jumps tonight (each team's usual jumper among tonight's starters), each jumper's record in the
// saved box scores (shrunk toward 50%), head-to-head odds, and how often the team that gets the ball first scores
// the first basket (league rate from the same games).
function tipStats() {
  const c = boxCache(), jumper = {}, teamJ = {}; let games = 0, firstToPoss = 0;
  for (const [k, b] of Object.entries(c)) {
    if (!k.startsWith('NBA:') || !b.tip) continue;
    games++; if (b.tip.first && b.tip.first === b.tip.poss) firstToPoss++;
    for (const j of b.tip.j) {
      const r = (jumper[j.id] ||= { n: 0, w: 0, name: j.n }); r.n++; if (j.t === b.tip.poss) r.w++;
      (teamJ[j.t] ||= []).push({ id: j.id, date: b.date, name: j.n });
    }
  }
  for (const t of Object.keys(teamJ)) teamJ[t].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return { jumper, teamJ, games, rFirst: (firstToPoss + 0.56 * 20) / (games + 20) };   // shrink toward the long-run ~56%
}
// who takes each team's first shot (recent box scores): counts per player, games, newest first
function firstShotStats(teamId) {
  const c = boxCache(), cnt = {}, made = {}; let n = 0;
  for (const [k, b] of Object.entries(c)) {
    if (!k.startsWith('NBA:') || !b.fs) continue; const f = b.fs[String(teamId)]; if (!f) continue;
    n++; cnt[f.shot] = (cnt[f.shot] || 0) + 1; if (f.make) made[f.make] = (made[f.make] || 0) + 1;
  }
  return { n, cnt, made };
}
function tipFor(ev, TS = tipStats()) {
  if (ev.sport !== 'NBA') return null;
  const official = REG.pregame[`NBA:${ev.eventId}`]?.starters || {};
  const pick = teamId => {
    const recent = (TS.teamJ[String(teamId)] || []).slice(0, 8);
    if (!recent.length) return null;
    const out = new Set(teamRoster('NBA', teamId).filter(r => ['out', 'inactive'].includes(effStatus(r))).map(r => String(r.playerId)));
    const five = official[String(teamId)] ? new Set(official[String(teamId)].map(String)) : null;
    const count = {}; for (const r of recent) if (!out.has(r.id) && (!five || five.has(r.id))) count[r.id] = (count[r.id] || 0) + 1;
    const id = Object.keys(count).sort((a, b) => count[b] - count[a])[0]; if (!id) return null;
    const rec = TS.jumper[id] || { n: 0, w: 0, name: recent.find(r => r.id === id)?.name };
    return { id, name: rec.name || recent.find(r => r.id === id)?.name || '?', w: rec.w, n: rec.n, usual: count[id], of: recent.length, rate: (rec.w + 2) / (rec.n + 4) };
  };
  const A = pick(ev.awayTeamId), H = pick(ev.homeTeamId);
  let pA = 0.5;
  if (A && H) pA = A.rate * (1 - H.rate) / (A.rate * (1 - H.rate) + H.rate * (1 - A.rate));
  else if (A) pA = A.rate; else if (H) pA = 1 - H.rate;
  return { pAway: pA, pHome: 1 - pA, away: A, home: H, rFirst: TS.rFirst, games: TS.games, known: Boolean(A || H) };
}
function computeFirst() {
  if (FS_MKT[APP.sport]) { try { refreshAllSims(); } catch {} }
  const model = [...fsModelIndex().values()], rows = [];
  const teamOf = {};
  for (const sp of Object.keys(FS_MKT)) teamOf[sp] = fsResolver([...REG.players.values()].filter(r => r.sport === sp).map(r => ({ name: r.playerName, value: r.teamAbbr })));
  for (const { sport, ev, data, t } of FS.data.values()) {
    const label = `${shortTeam(ev.away_team)} @ ${shortTeam(ev.home_team)}`;
    const players = fsPriceEvent(data, sport);
    // model rows for THIS game only (matched by team names + start time)
    const mine = model.filter(m => m.sim.ev.sport === sport && glMatch(m.sim.ev, [ev]));
    const modelOf = fsResolver(mine.map(m => ({ name: m.name, value: m })));
    for (const [k, g] of players) {
      const bestQ = g.quotes.reduce((b, q) => !b || payout(q.price) > payout(b.price) ? q : b, null);
      const fair = fsConsensus(g, bestQ.book) || fsConsensus(g, null);
      if (!fair) continue;
      const m = modelOf(g.player);
      const ev$ = fair.n && g.fairBy.size > 1 ? fair.p * payout(bestQ.price) - (1 - fair.p) : null;
      rows.push({ id: `fs|${ev.id}|${k}`, sport, sportKey: OL_SPORTS[sport].key, market: FS_MKT[sport].key, mLabel: FS_MKT[sport].label, home: ev.home_team, away: ev.away_team,
        eventId: ev.id, label, start: ev.commence_time, player: g.player, team: m?.team || teamOf[sport](g.player) || '',
        price: bestQ.price, book: bestQ.title, bookKey: bestQ.book, pWin: fair.p, pLose: 1 - fair.p, nBooks: g.quotes.length,
        ev: ev$, stake: ev$ > 0 ? kellyStake(fair.p, 1 - fair.p, bestQ.price) : 0, modelP: m ? m.p : null, lineup: m?.lineup || null,
        pData: m?.pData ?? null, pProj: m?.pProj ?? null, rank: m?.rank ?? null, shots: m?.shots ?? 0, fsGames: m?.games ?? 0,
        prices: [...g.quotes].sort((a, b) => payout(b.price) - payout(a.price)), t, holds: players.holds });
    }
  }
  FS.rows = rows;
}
async function scanFirst(force = false) {
  if (FS.busy) return;
  if (!hasOdds()) { $('fsStatus').innerHTML = '<span class="amber">Add your Odds API key first.</span>'; return; }
  FS.busy = true; FS.errors = []; $('fsScanBtn').disabled = true;
  // the model % needs the NBA games, rosters and game logs loaded: switch the top sport to NBA if needed
  try {
    if (APP.sport !== 'NBA') {
      $('fsStatus').textContent = 'Loading the NBA model (games, rosters, game logs) so the cards get a model %…';
      APP.sport = 'NBA'; APP.eventId = null; APP.simCache.clear(); renderChrome();
      await syncSport(false, true);
    }
    $('fsStatus').textContent = 'Loading NBA rosters and game logs…';
    await preloadSlate();
  } catch (e) { logReq('first basket model', 'error', e.message); }
  const cache = (() => { try { return JSON.parse(localStorage.getItem(FS_CACHE_KEY) || '{}'); } catch { return {}; } })();
  const now = Date.now(), ttl = ttlMin(STORE.fs.sports?.[0] || 'NBA') * 60e3, events = [];
  try {
    for (const sport of STORE.fs.sports) {
      $('fsStatus').textContent = `Loading ${sport} games…`;
      for (const e of await oddsGet(`${OL_SPORTS[sport].key}/events`, {})) {   // free call
        const t = new Date(e.commence_time).getTime();
        if (t > now && t < now + FS_DAYS[sport] * 864e5) events.push({ sport, ev: e });
      }
    }
    let done = 0;
    const queue = [...events];
    const worker = async () => {
      while (queue.length) {
        const { sport, ev } = queue.shift(), mk = FS_MKT[sport].key, c = cache[ev.id];
        if (!force && c && c.mk === mk && now - c.t < ttl) FS.data.set(ev.id, { sport, ev, data: c.data, t: c.t });
        else {
          try {
            const data = await oddsGet(`${OL_SPORTS[sport].key}/events/${ev.id}/odds`, { bookmakers: SHARP_SET, markets: mk, oddsFormat: 'american' });
            const t = Date.now();
            FS.data.set(ev.id, { sport, ev, data, t }); cache[ev.id] = { t, mk, data };
          } catch (e) { FS.errors.push(`${shortTeam(ev.away_team)} @ ${shortTeam(ev.home_team)}: ${e.message}`); if (/401|429/.test(e.message)) queue.length = 0; }
        }
        $('fsStatus').textContent = `Loading first-scorer boards ${++done}/${events.length}…`;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const live = new Set(events.map(x => x.ev.id));
    for (const k of [...FS.data.keys()]) if (!live.has(k)) FS.data.delete(k);
    try { localStorage.setItem(FS_CACHE_KEY, JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([, v]) => now - v.t < 864e5).sort((a, b) => b[1].t - a[1].t).slice(0, 40)))); } catch {}
    FS.events = events.length;
  } catch (e) { FS.errors.push(e.message); }
  finally { FS.busy = false; $('fsScanBtn').disabled = false; }
  // NBA: official starting fives are posted ~30 min before tip; re-check games starting within 2 hours
  if (APP.sport === 'NBA' && STORE.fs.sports.includes('NBA')) {
    $('fsStatus').textContent = 'Loading recent NBA box scores (opening jump balls)…';
    try { if (await ensureBoxes(eventsForSport(), 8)) APP.simCache.clear(); } catch {}
    $('fsStatus').textContent = 'Checking official NBA starting lineups…';
    const soon = eventsForSport().filter(ev => ev.state === 'pre' && new Date(ev.start).getTime() - Date.now() < 2 * 3600e3);
    try { if (soon.length && await ensurePregame(soon, true)) APP.simCache.clear(); } catch {}
  }
  computeFirst();
  renderFirst();
}
/* =====================================================================
   PROP ANALYZER (NBA): consensus line, projection, cover %, season record and a game-by-game chart with a
   line slider (alt lines) → hit % over the last 10 games (or the season so far while there are fewer than 10).
   Everything except the consensus line comes from the model and ESPN game logs.
   ===================================================================== */
const PA_MKTS = {
  NBA: [['nba_pts', 'Points', 'PTS'], ['nba_reb', 'Rebounds', 'REB'], ['nba_ast', 'Assists', 'AST'], ['nba_3pm', '3-Pointers', '3PM'], ['nba_pra', 'Pts+Reb+Ast', 'PRA']],
  NFL: [['pass_yds', 'Passing Yds', 'Pass Yds'], ['pass_cmp', 'Completions', 'Cmp'], ['pass_att', 'Pass Attempts', 'Pass Att'], ['pass_td', 'Passing TDs', 'Pass TD'], ['rush_yds', 'Rushing Yds', 'Rush Yds'],
    ['rush_att', 'Carries', 'Carries'], ['rec', 'Receptions', 'Rec'], ['rec_yds', 'Receiving Yds', 'Rec Yds'], ['rush_rec_yds', 'Rush+Rec Yds', 'Rush+Rec']]
};
STORE.pa = { sp: 'NBA', mkt: 'nba_pts', game: '', q: '', sort: 'cover', ...(STORE.pa || {}) };
const paSp = () => (STORE.pa.sp === 'NFL' ? 'NFL' : 'NBA');
const paMk = () => PA_MKTS[paSp()];
const PA = { open: null, slide: {}, busy: false, msg: '', loaded: false, cur: {} };
const paShort = n => String(n || '').split(' ').filter(w => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0] || n;
function paRows() {
  const out = [], q = normName(STORE.pa.q || '');
  for (const sim of APP.simCache.values()) {
    if (sim.ev.sport !== paSp() || sim.ev.state !== 'pre' || !sim.players) continue;
    if (STORE.pa.game && sim.ev.eventId !== STORE.pa.game) continue;
    for (const r of [...sim.players, ...(sim.players.derived || [])]) {
      if (r.market !== STORE.pa.mkt || !(r.mean > 0) || r.binary) continue;
      if (q && !normName(r.name).includes(q) && !normName(r.team).includes(q)) continue;
      const bk = STORE.propBook[r.id], line = bk?.line ?? null;
      const logs = logAll(paSp(), r.playerId, r.market) || [];          // this season, most recent first
      const win = logs.length >= 10 ? logs.slice(0, 10) : logs;       // L10, or the season so far
      const pr = line !== null ? probAtLine(r, line) : null, pO = pr ? pr.over / Math.max(1e-9, pr.over + pr.under) : null;
      const rec = line === null ? null : logs.reduce((a, g) => (g.v > line ? a.o++ : g.v < line ? a.u++ : a.p++, a), { o: 0, u: 0, p: 0 });
      const graded = line === null ? [] : win.filter(g => g.v !== line);
      const books = bk?.over && bk?.under ? devig(bk.over, bk.under) : null;
      out.push({ r, sim, line, bk, books, proj: r.mean, team: r.team, opp: r.team === sim.ev.homeAbbr ? sim.ev.awayAbbr : sim.ev.homeAbbr, home: r.team === sim.ev.homeAbbr,
        logs, win, rec, hit: graded.length ? graded.filter(g => g.v > line).length / graded.length : null, pO, side: pO === null ? null : pO >= 0.5 ? 'O' : 'U',
        cover: pO === null ? null : Math.max(pO, 1 - pO), diff: line === null ? null : r.mean - line });
    }
  }
  const k = STORE.pa.sort, val = x => k === 'proj' ? x.proj : k === 'diff' ? (x.diff === null ? null : Math.abs(x.diff)) : k === 'hit' ? (x.hit === null ? null : Math.max(x.hit, 1 - x.hit)) : k === 'name' ? null : x.cover;
  return k === 'name' ? out.sort((a, b) => a.r.name.localeCompare(b.r.name)) : out.sort((a, b) => (val(b) ?? -1) - (val(a) ?? -1) || b.proj - a.proj);
}
// bar chart of every game this season (oldest → newest), coloured against the slider line
function paChart(x, L) {
  const games = [...x.logs].reverse(), n = games.length;
  if (!n) return '<div class="xs muted">No games played this season yet.</div>';
  const projV = x.proj ?? null;
  const W = Math.max(n * 26 + 40, Math.min(Math.max(300, (PA.cw || 600) - 30), 1100)), H = 190, top = 18, base = 150, maxV = Math.max(...games.map(g => g.v), L, projV ?? 0) * 1.12 || 1;
  const y = v => base - (v / maxV) * (base - top), bw = Math.min(34, (W - 40) / n - 6);
  const lastTen = new Set(games.slice(-10).map((g, i) => n - Math.min(10, n) + i));
  const bars = games.map((g, i) => {
    const cx = 30 + i * ((W - 40) / n) + ((W - 40) / n) / 2, col = g.v > L ? 'var(--green)' : g.v < L ? 'var(--rose)' : 'var(--muted)';
    return `<g><rect x="${(cx - bw / 2).toFixed(1)}" y="${y(g.v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, base - y(g.v)).toFixed(1)}" rx="3" fill="${col}" opacity="${lastTen.has(i) ? 0.95 : 0.45}"/>
      <text x="${cx.toFixed(1)}" y="${(y(g.v) - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor">${fmtN(g.v)}</text>
      <text x="${cx.toFixed(1)}" y="${base + 13}" text-anchor="middle" font-size="9" fill="var(--muted)">${g.home ? '' : '@'}${esc(String(g.opp || '').slice(0, 4))}</text>
      <text x="${cx.toFixed(1)}" y="${base + 25}" text-anchor="middle" font-size="8" fill="var(--muted)">${esc(String(g.date || '').slice(5, 10).replace('-', '/'))}</text></g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto;color:var(--text, currentColor)" role="img" aria-label="Game log vs line">
    <line x1="24" x2="${W - 6}" y1="${base}" y2="${base}" stroke="var(--muted)" stroke-width="0.5"/>
    ${bars}
    <line x1="24" x2="${W - 6}" y1="${y(L).toFixed(1)}" y2="${y(L).toFixed(1)}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="5 4"/>
    <text x="4" y="${(y(L) + 3).toFixed(1)}" font-size="10" fill="var(--amber)">${fmtN(L)}</text>
    ${projV === null ? '' : `<line x1="24" x2="${W - 6}" y1="${y(projV).toFixed(1)}" y2="${y(projV).toFixed(1)}" stroke="var(--sky)" stroke-width="1" stroke-dasharray="2 3" opacity="0.8"/>`}
  </svg>`;
}
function paProb(r, L) {
  if (!r || r.noModel) return null;
  if (r.market === 'nba_dd' && r.comps) {
    const k = Math.floor(L) + 1, [a, b, c] = r.comps.map(q => clamp(1 - normCdf((k - 0.5 - q.mean) / q.sd), 0, 1));
    const over = a * b + a * c + b * c - 2 * a * b * c; return { over, under: 1 - over };
  }
  if (r.binary) return null;
  return probAtLine(r, L);
}
function paDetail(x) {
  const id = x.key || x.r.id, step = 0.5, vals = x.logs.map(g => g.v);
  PA.cur[id] = x;
  const ref = x.proj ?? x.line ?? (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 10);
  const lo = Math.max(0, Math.floor(Math.min(ref, ...(vals.length ? vals : [ref])) - 4)), hi = Math.ceil(Math.max(ref, x.line ?? 0, ...(vals.length ? vals : [ref])) + 4);
  const L = PA.slide[id] ?? (x.line ?? Math.round(ref * 2) / 2 - (Number.isInteger(Math.round(ref * 2) / 2) ? 0.5 : 0));
  const pr = paProb(x.r, L), pO = pr ? pr.over / Math.max(1e-9, pr.over + pr.under) : null;
  const stat = arr => { const g = arr.filter(v => v.v !== L), o = g.filter(v => v.v > L).length; return g.length ? `${o}/${g.length} <span class="muted">(${pct(o / g.length, 0)})</span>` : '—'; };
  const last10 = x.logs.slice(0, 10), lab = x.logs.length >= 10 ? 'Last 10' : `Season (${x.logs.length} games)`;
  const avg = arr => arr.length ? fmtN(arr.reduce((a, g) => a + g.v, 0) / arr.length) : '—';
  return `<div class="stack" style="gap:.5rem">
    <div class="row between xs" style="flex-wrap:wrap;gap:.5rem">
      <span><b>${esc(x.r.name)}</b> <span class="muted">${esc(x.team)} ${x.home ? 'vs' : '@'} ${esc(x.opp)} · ${esc(x.mLabel || paMk().find(m => m[0] === STORE.pa.mkt)?.[1] || '')}</span></span>
      <span class="muted">${x.proj === null ? (x.dd ? 'Double-double = 2 of PTS/REB/AST at 10+' : 'Game log only') : `Projection <b class="sky">${fmtN(x.proj)}</b>`}${x.line !== null ? ` · ${x.lineLab ? 'card line' : 'consensus'} <b>${fmtN(x.line)}</b>` : ''} · avg ${lab.toLowerCase().startsWith('last') ? 'L10' : 'season'} ${avg(x.win)}</span>
    </div>
    <div class="table-wrap pa-chart" style="padding-bottom:.2rem">${paChart(x, L)}</div>
    <div class="row xs" style="gap:.6rem;align-items:center;flex-wrap:wrap">
      <label for="paSlide" class="muted">Line</label>
      <input id="paSlide" data-paslide="${esc(id)}" type="range" min="${lo + 0.5}" max="${hi - 0.5}" step="${step}" value="${L}" style="flex:1;min-width:180px">
      <b class="mono amber pa-lval" style="min-width:3.5rem">${fmtN(L)}</b>
      ${x.line !== null ? `<button type="button" class="xs" data-pareset="${esc(id)}">Reset to ${fmtN(x.line)}${x.lineLab ? ` (${esc(x.lineLab)})` : ''}</button>` : ''}
    </div>
    <div class="grid g4 xs pa-stats">
      <div class="inset"><div class="muted">${x.dd ? 'DD hit' : 'Over hit'} · ${lab}</div><div class="b">${stat(x.win)}</div></div>
      <div class="inset"><div class="muted">${x.dd ? 'DD hit' : 'Over hit'} · season</div><div class="b">${stat(x.logs)}</div></div>
      <div class="inset"><div class="muted">${x.dd ? 'DD hit' : 'Over hit'} · last 5</div><div class="b">${stat(x.logs.slice(0, 5))}</div></div>
      <div class="inset"><div class="muted">Model at ${fmtN(L)}</div><div class="b">${pO === null ? '<span class="muted">no model projection for this player</span>' : `<span class="${pO >= 0.5 ? 'green' : 'rose'}">${x.dd ? 'Yes' : 'O'} ${pct(pO, 0)}</span> / ${x.dd ? 'No' : 'U'} ${pct(1 - pO, 0)} <span class="muted mono">${fmtOdds(toAmerican(Math.max(pO, 1 - pO)))}</span>`}</div></div>
    </div>
    <div class="xs muted">${x.dd ? 'Bars: his 2nd-best of points / rebounds / assists each game (a double-double when it reaches 10, i.e. above the 9.5 line). ' : 'Bars: each game this season '}(bright = the last 10), green above the line, red below, grey = exactly on it. Amber dashes = the slider line${x.proj === null ? '' : ', blue dots = tonight\'s projection'}. Slide to check ${x.dd ? 'other thresholds' : 'alt lines'}.</div>
  </div>`;
}
function renderAnalyzer() {
  const el = $('paBody'); if (!el) return;
  const SP = paSp();
  if (!paMk().some(m => m[0] === STORE.pa.mkt)) STORE.pa.mkt = paMk()[0][0];
  $('paSport').querySelectorAll('[data-pasp]').forEach(b => b.classList.toggle('on', b.dataset.pasp === SP));
  $('paMkts').innerHTML = paMk().map(([k, , s]) => `<button type="button" data-pamkt="${k}" class="${STORE.pa.mkt === k ? 'on' : ''}">${s}</button>`).join('');
  const games = [...APP.simCache.values()].filter(s => s.ev.sport === SP && s.ev.state === 'pre').map(s => s.ev).sort((a, b) => new Date(a.start) - new Date(b.start));
  $('paGame').innerHTML = `<option value="">All games (${games.length})</option>` + games.map(e => `<option value="${e.eventId}" ${STORE.pa.game === e.eventId ? 'selected' : ''}>${esc(e.awayAbbr)} @ ${esc(e.homeAbbr)} · ${new Date(e.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</option>`).join('');
  $('paSort').value = STORE.pa.sort; $('paSearch').value = STORE.pa.q || '';
  if (APP.sport !== SP || !games.length) { el.innerHTML = `<div class="inset xs muted">${PA.busy ? esc(PA.msg) : `No upcoming ${SP} games loaded yet.`}</div>`; return; }
  const rows = paRows(), withLine = rows.filter(x => x.line !== null).length;
  const triedLines = Boolean(AF.at?.[SP]);
  $('paStatus').innerHTML = `${rows.length} players · ${withLine} with a sportsbook line${withLine < rows.length ? ` · <span class="muted">${triedLines ? `${rows.length - withLine} have no line posted by the books (yet)` : `press <b>Load lines</b> for the books' consensus lines (about 1 credit per market per game; cached ${STORE.ol.ttl} min)`}</span>` : ''}${PA.msg ? ` · ${esc(PA.msg)}` : ''}`;
  if (!rows.length) { el.innerHTML = '<div class="inset xs muted">No players match.</div>'; return; }
  const openX = rows.find(x => x.r.id === PA.open);
  PA.cw = el.clientWidth || 600;   // chart drawn at the real width, so text stays the same size on phone and desktop
  el.innerHTML = (openX ? `<div class="inset pa-detail-box" style="margin-bottom:.6rem">${paDetail(openX)}<div style="text-align:right;margin-top:.3rem"><button type="button" class="xs" data-paclose>Close ✕</button></div></div>` : '') + `<div class="table-wrap"><table class="pa-table"><thead><tr><th>Player</th><th>Matchup</th><th>Line</th><th>Proj</th><th>Diff</th><th>Cover</th><th>Season O-U</th><th>Hit ${'L10'}</th><th>Books O%</th></tr></thead><tbody>${rows.map(x => {
    const open = PA.open === x.r.id, n = x.win.length;
    return `<tr data-paopen="${esc(x.r.id)}" style="cursor:pointer" class="${open ? 'pa-open' : ''}">
      <td><b>${esc(x.r.name)}</b> <span class="xs muted">${open ? '▴' : '▾'}</span></td>
      <td class="xs">${esc(x.team)} ${x.home ? 'vs' : '@'} ${esc(x.opp)}</td>
      <td class="mono">${x.line === null ? '<span class="muted">—</span>' : `${fmtN(x.line)}${x.bk?.nBooks ? ` <span class="xs muted">${x.bk.nBooks}bk</span>` : ''}`}</td>
      <td class="mono sky b">${fmtN(x.proj)}</td>
      <td class="mono ${x.diff === null ? '' : x.diff > 0 ? 'green' : 'rose'}">${x.diff === null ? '—' : `${x.diff > 0 ? '+' : ''}${fmtN(x.diff)}`}</td>
      <td class="mono b">${x.cover === null ? '—' : `<span class="${x.side === 'O' ? 'green' : 'rose'}">${x.side === 'O' ? 'Over' : 'Under'}</span> ${pct(Math.min(x.cover, 0.99), 0)}`}</td>
      <td class="mono">${x.rec ? `${x.rec.o}-${x.rec.u}${x.rec.p ? `-${x.rec.p}` : ''}` : '—'}</td>
      <td class="mono">${x.hit === null ? '—' : `${pct(x.hit, 0)} <span class="xs muted">${n < 10 ? `${n}g` : ''}</span>`}</td>
      <td class="mono">${x.books === null ? '—' : pct(x.books, 0)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
async function openAnalyzer(loadLines = false) {
  if (PA.busy) return;
  const SP = paSp();
  PA.busy = true; PA.msg = `Loading ${SP} games, rosters and game logs…`; renderAnalyzer();
  try {
    if (APP.sport !== SP) { APP.sport = SP; APP.eventId = null; APP.simCache.clear(); renderChrome(); await syncSport(false, true); }
    await preloadSlate(); refreshAllSims();
    if (loadLines) { PA.msg = 'Loading sportsbook lines…'; renderAnalyzer(); await autoFillLines(SP, false); refreshAllSims(); }
    PA.msg = '';
  } catch (e) { PA.msg = e.message; }
  PA.busy = false; PA.loaded = true; renderAnalyzer();
}
// rotate / resize: redraw an open chart at the new width
let paResizeT = null;
window.addEventListener('resize', () => { clearTimeout(paResizeT); paResizeT = setTimeout(() => {
  if (APP.view === 'analyzer' && PA.open) renderAnalyzer();
  if (APP.view === 'outliers' && OL.chart) renderOutliers();
  if (APP.view === 'testing') renderTesting();
}, 250); });
// reset-to-line works on any page: re-draw that panel in place
document.addEventListener('click', e => {
  const r = e.target.closest?.('[data-pareset]'); if (!r) return;
  const id = r.dataset.pareset, x = PA.cur[id], box = r.closest('.pa-detail-box'); delete PA.slide[id];
  if (x && box) { const keep = box.querySelector('[data-paclose], [data-olchartclose]')?.outerHTML || ''; box.innerHTML = paDetail(x) + (keep ? `<div style="text-align:right;margin-top:.3rem">${keep}</div>` : ''); }
});
// the same analysis for a prop outlier card: model row + this season's game log, slider starts at the card's line
/* =====================================================================
   🔍 ANALYZE — opponent defensive matchup for one prop (Prop outliers cards; NBA + NFL)
   Everything comes from this season's ESPN box scores (every player's line in every game) and the
   player's ESPN game logs. Nothing is estimated from betting lines. Metrics with too few games say so.
   ===================================================================== */
const AN = { open: null, busy: false, msg: '', h2h: {}, res: new Map() };
const AN_SP = {
  NBA: {
    mkt: { nba_pts: ['pts'], nba_reb: ['reb'], nba_ast: ['ast'], nba_3pm: ['tpm'], nba_blk: ['blk'], nba_stl: ['stl'], nba_pra: ['pts', 'reb', 'ast'], nba_pr: ['pts', 'reb'], nba_pa: ['pts', 'ast'], nba_ra: ['reb', 'ast'] },
    bin: { nba_dd: l => ['pts', 'reb', 'ast', 'blk', 'stl'].filter(k => (l[k] || 0) >= 10).length >= 2 ? 1 : 0 },
    name: { nba_pts: 'points', nba_reb: 'rebounds', nba_ast: 'assists', nba_3pm: 'threes', nba_blk: 'blocks', nba_stl: 'steals', nba_pra: 'pts+reb+ast', nba_pr: 'pts+reb', nba_pa: 'pts+ast', nba_ra: 'reb+ast', nba_dd: 'double-doubles' },
    binTxt: { nba_dd: 'double-double' },
    pos: { G: 'guard', F: 'forward', C: 'center' },
    line: a => ({ id: a[0], name: a[1], team: a[2], pos: a[3], min: a[4], pts: a[5], reb: a[6], ast: a[7], tpm: a[8], blk: a[9], stl: a[10], st: a[11], fga: a[12], fta: a[13], tpa: a[14], to: a[15] }),
    log: g => ({ min: statFrom(g.names, g.stats, ['minutes']) ?? 0, pts: statFrom(g.names, g.stats, LOG_STATS.nba_pts) ?? 0, reb: statFrom(g.names, g.stats, LOG_STATS.nba_reb) ?? 0, ast: statFrom(g.names, g.stats, LOG_STATS.nba_ast) ?? 0,
      tpm: statFrom(g.names, g.stats, LOG_STATS.nba_3pm) ?? 0, blk: statFrom(g.names, g.stats, LOG_STATS.nba_blk) ?? 0, stl: statFrom(g.names, g.stats, LOG_STATS.nba_stl) ?? 0 }),
    played: l => l.min > 0,
    vol: () => ({ f: l => l.min, lab: 'min', k: 0.75, floor: 15 }),
    start: () => { const n = new Date(), yr = n.getMonth() < 8 ? n.getFullYear() - 1 : n.getFullYear(); return new Date(yr, 9, 1); },
    logSeason: d => d.getFullYear() + 1,   // ESPN names NBA seasons by the year they end
    alpha: mm => mm === 'nba_dd' ? 0.6 : anAvg(AN_SP.NBA.mkt[mm].map(k => ({ pts: 1, reb: 0.5, ast: 0.8, tpm: 1, blk: 0.3, stl: 0.5 })[k])),
    envLab: 'Minutes, pace & environment'
  },
  NFL: {
    mkt: { pass_yds: ['pyd'], pass_td: ['ptd'], pass_int: ['int'], pass_cmp: ['cmp'], pass_att: ['att'], rush_yds: ['ryd'], rush_att: ['car'], rec: ['rec'], rec_yds: ['cyd'], rush_rec_yds: ['ryd', 'cyd'] },
    bin: { anytime_td: l => (l.rtd || 0) + (l.ctd || 0) > 0 ? 1 : 0 },
    name: { pass_yds: 'passing yards', pass_td: 'passing TDs', pass_int: 'interceptions', pass_cmp: 'completions', pass_att: 'pass attempts', rush_yds: 'rushing yards', rush_att: 'carries', rec: 'receptions', rec_yds: 'receiving yards', rush_rec_yds: 'rush+rec yards', anytime_td: 'TD scorers' },
    binTxt: { anytime_td: 'touchdown' },
    pos: { QB: 'quarterback', RB: 'running back', WR: 'wide receiver', TE: 'tight end' },
    line: a => ({ id: a[0], name: a[1], team: a[2], pos: a[3], att: a[4], cmp: a[5], pyd: a[6], ptd: a[7], int: a[8], car: a[9], ryd: a[10], rtd: a[11], rec: a[12], cyd: a[13], ctd: a[14], tgt: a[15] }),
    log: g => { const f = k => statFrom(g.names, g.stats, [k]) ?? 0;
      return { att: f('passingAttempts'), cmp: f('completions'), pyd: f('passingYards'), ptd: f('passingTouchdowns'), int: f('interceptions'), car: f('rushingAttempts'), ryd: f('rushingYards'), rtd: f('rushingTouchdowns'),
        rec: f('receptions'), cyd: f('receivingYards'), ctd: f('receivingTouchdowns'), tgt: f('receivingTargets') }; },
    played: l => l.att + l.car + l.rec + l.tgt > 0,
    // "comparable" = same position with a similar workload for this market
    vol: mm => /^pass/.test(mm) ? { f: l => l.att, lab: 'pass att', k: 0.6, floor: 15 } : /^rush_(yds|att)$/.test(mm) ? { f: l => l.car, lab: 'carries', k: 0.6, floor: 5 }
      : mm === 'rec' || mm === 'rec_yds' ? { f: l => l.tgt || l.rec, lab: 'targets', k: 0.6, floor: 3 } : { f: l => l.car + (l.tgt || l.rec), lab: 'touches', k: 0.6, floor: 4 },
    start: () => { const n = new Date(), yr = n.getMonth() < 6 ? n.getFullYear() - 1 : n.getFullYear(); return new Date(yr, 7, 20); },
    logSeason: d => d.getFullYear(),      // NFL seasons are named by the year they start
    alpha: mm => mm === 'pass_int' ? 0.3 : /att|cmp|^rec$/.test(mm) ? 0.5 : 0.9,
    envLab: 'Pace & scoring environment'
  }
};
const anOK = r => AN_SP[r.sport] && (AN_SP[r.sport].mkt[r.mm] || AN_SP[r.sport].bin[r.mm]) && (r.side !== 'Yes' || AN_SP[r.sport].bin[r.mm]);
const anVal = (sp, l, mm) => { const C = AN_SP[sp]; return C.bin[mm] ? C.bin[mm](l) : C.mkt[mm] ? C.mkt[mm].reduce((a, k) => a + (l[k] || 0), 0) : null; };
const anAvg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
// NFL box scores don't list positions: map player id → QB/RB/WR/TE from every team's roster (cached 3 days)
const ANPOS_KEY = 'apexquant.nflpos';
async function anNflPositions(teams) {
  let c = null; try { c = JSON.parse(localStorage.getItem(ANPOS_KEY) || 'null'); } catch {}
  if (c && Date.now() - c.t < 3 * 864e5 && Object.keys(c.m || {}).length > 500) return (AN.nflPos = c.m);
  const m = {}, q = [...teams];
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const tid = q.shift(); try {
    const d = await fetchJson(urlFor('NFL', `teams/${tid}/roster`), 12000, 0);
    for (const e of d.athletes || []) for (const a of (Array.isArray(e.items) ? e.items : [e])) { const g = positionGroup('NFL', a.position?.abbreviation); if (a.id && ['QB', 'RB', 'WR', 'TE'].includes(g)) m[String(a.id)] = g; }
  } catch {} } }));
  for (const r of REG.players.values()) if (r.sport === 'NFL' && ['QB', 'RB', 'WR', 'TE'].includes(r.group)) m[r.playerId] = r.group;
  try { localStorage.setItem(ANPOS_KEY, JSON.stringify({ t: Date.now(), m })); } catch {}
  return (AN.nflPos = m);
}
function anPosOf(sp, l) {
  if (sp !== 'NFL') return l.pos;
  const m = AN.nflPos || {};
  if (m[l.id]) return m[l.id];
  const g = positionGroup('NFL', l.pos); if (['QB', 'RB', 'WR', 'TE'].includes(g)) return g;
  return l.att >= 5 ? 'QB' : l.car > (l.tgt || l.rec) ? 'RB' : (l.tgt || l.rec) > 0 ? 'WR' : '';
}
// a team's finished games this season (newest first): { date, opp abbr, against: lines of the players it faced, total points }
function anGames(sp, tid) {
  const c = boxCache(), t0 = AN_SP[sp].start().getTime(), out = [];
  for (const g of teamGames(sp, tid)) {
    if (new Date(g.date).getTime() < t0) continue;
    const b = c[`${sp}:${g.id}`]; if (!b?.pl?.length) continue;
    out.push({ id: g.id, date: g.date, opp: g.opp, home: g.home, total: g.pf + g.pa, pa: g.pa, against: b.pl.filter(a => a[2] !== String(tid)).map(a => { const l = AN_SP[sp].line(a); l.pos = anPosOf(sp, l); return l; }) });
  }
  return out;
}
const anTeams = sp => { const ids = new Set(), t0 = AN_SP[sp].start().getTime(); for (const [k, evs] of Object.entries(resultsCache())) if (k.startsWith(sp + ':')) for (const ev of evs || []) { if (ev.season?.type === 1 || new Date(ev.date).getTime() < t0) continue; for (const c of ev.competitions?.[0]?.competitors || []) if (c.team?.id) ids.add(String(c.team.id)); } return [...ids]; };
// box scores of every team's last 20 games this season (once; afterwards only new games are fetched)
async function anEnsureLeague(sp, onProgress) {
  await seasonResultEvents(sp);
  const teams = anTeams(sp);
  const posJob = sp === 'NFL' ? anNflPositions(teams) : null;
  const c = boxCache(), t0 = AN_SP[sp].start().getTime(), want = new Set();
  for (const tid of teams) for (const g of teamGames(sp, tid).filter(g => new Date(g.date).getTime() >= t0).slice(0, 20)) if (!c[`${sp}:${g.id}`]?.pl || (sp === 'NBA' && ((c[`${sp}:${g.id}`].pl[0] && c[`${sp}:${g.id}`].pl[0].length < 16) || c[`${sp}:${g.id}`].zn === undefined))) want.add(g.id);
  const total = want.size, queue = [...want]; let done = 0, n = 0;
  if (total) {
    const tick = () => { AN.msg = `Loading this season's ${sp} box scores from ESPN: ${done}/${total} games (first time only)…`; anPaint(); };
    tick();
    let unsaved = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) { const id = queue.shift(); try { const b = parseBox(sp, await fetchJson(urlFor(sp, `summary?event=${id}`), 15000, 0)); if (b) { c[`${sp}:${id}`] = b; n++; unsaved++; } } catch {} done++;
      if (done % 5 === 0) tick();
      if (unsaved >= 12) { unsaved = 0; saveBox(); onProgress?.(done, total); } } }));   // save as we go: leaving the page doesn't lose what loaded
    if (unsaved) saveBox();
  }
  await posJob;
  return n;
}
// the player's game logs: this season + the 2 before (for head-to-head)
async function anEnsureLogs(sp, pid) {
  if (!REG.logs[`${sp}:${pid}`]) await fetchGamelog(sp, pid).catch(() => { REG.logs[`${sp}:${pid}`] = { t: Date.now(), games: [] }; });
  const k = `${sp}:${pid}`; if (AN.h2h[k]) return;
  const cfg = SPORTS[sp], yr = AN_SP[sp].logSeason(AN_SP[sp].start()), past = [];
  for (const y of [yr - 1, yr - 2]) { try { past.push(...parseGamelog(await fetchJson(`https://site.web.api.espn.com/apis/common/v3/sports/${cfg.sport}/${cfg.league}/athletes/${pid}/gamelog?season=${y}`, 10000, 0))); } catch {} }
  AN.h2h[k] = past;
}
function anPlayer(r) {
  const sp = r.sport; let P = null;
  if (r.pid) P = [...REG.players.values()].find(p => p.sport === sp && p.playerId === String(r.pid));
  if (!P) P = fsResolver([...REG.players.values()].filter(p => p.sport === sp).map(p => ({ name: p.playerName, value: p })))(r.player);
  if (!P) return null;
  const start = new Date(r.start).getTime();
  const ev = [...REG.events.values()].filter(e => e.sport === sp && (String(e.awayTeamId) === String(P.teamId) || String(e.homeTeamId) === String(P.teamId)))
    .sort((a, b) => Math.abs(new Date(a.start) - start) - Math.abs(new Date(b.start) - start))[0];
  if (!ev) return { P };
  const home = String(ev.homeTeamId) === String(P.teamId);
  return { P, ev, oppId: String(home ? ev.awayTeamId : ev.homeTeamId), oppAbbr: home ? ev.awayAbbr : ev.homeAbbr, home };
}
function anCompute(r) {
  const sp = r.sport, C = AN_SP[sp];
  const who = anPlayer(r); if (!who?.ev) return { err: who ? `Couldn't find ${r.player}'s game on the ${sp} schedule.` : `Couldn't find ${r.player} on a loaded ${sp} roster (pick ${sp} at the top once, then come back).` };
  const { P, ev, oppId, oppAbbr } = who, mm = r.mm, bin = Boolean(C.bin[mm]), side = bin ? 'O' : r.side, line = bin ? 0.5 : r.line;
  const val = l => anVal(sp, l, mm);
  const hit = v => side === 'U' ? v < line : v > line, graded = v => bin || v !== line;
  const rate = xs => { const g = xs.filter(graded); return { h: g.filter(hit).length, n: g.length }; };
  const V = C.vol(mm);
  // the player: this season's log
  const mine = (REG.logs[`${sp}:${P.playerId}`]?.games || []).map(g => ({ g, l: C.log(g) })).filter(x => C.played(x.l));
  const vals = mine.map(x => val(x.l));
  const avgVol = mine.length ? anAvg(mine.slice(0, 10).map(x => V.f(x.l))) : null;
  const qualVol = avgVol ? Math.max(V.floor, Math.round(V.k * avgVol)) : V.floor;
  let pos = C.pos[P.group] ? P.group : sp === 'NFL' ? (AN.nflPos || {})[P.playerId] || null : null;
  if (!pos) { for (const b of Object.values(boxCache())) { const a = b.pl?.find(x => x[0] === P.playerId); if (a) { const l = C.line(a); const g = anPosOf(sp, l); if (C.pos[g]) { pos = g; break; } } } }
  // opponent + league from box scores
  const og = anGames(sp, oppId);
  const perGame = (games, f) => games.map(gm => gm.against.filter(f).reduce((a, l) => a + val(l), 0));
  const isPos = l => l.pos === pos, isQual = l => l.pos === pos && V.f(l) >= qualVol;
  const league = anTeams(sp).map(tid => { const gs = anGames(sp, tid); if (gs.length < 3) return null;
    const q = gs.flatMap(gm => gm.against.filter(isQual));
    return { tid, n: gs.length, team: anAvg(perGame(gs, () => true)), pos: pos ? anAvg(perGame(gs, isPos)) : null, qual: q.length ? anAvg(q.map(val)) : null, qn: q.length, total: anAvg(gs.map(g => g.total)) }; }).filter(Boolean);
  const lgAvg = k => anAvg(league.map(t => t[k]).filter(v => v !== null));
  const rankOf = (k, v) => { const xs = league.map(t => t[k]).filter(x => x !== null).sort((a, b) => a - b); return v === null || !xs.length ? null : { r: xs.filter(x => x < v - 1e-9).length + 1, of: xs.length }; };   // 1 = allows the least
  const win = (gs, W) => gs.slice(0, W);
  const T = { season: og.length ? anAvg(perGame(og, () => true)) : null };
  for (const W of [5, 10, 20]) T['l' + W] = og.length ? anAvg(perGame(win(og, W), () => true)) : null;
  const PO = { season: pos && og.length ? anAvg(perGame(og, isPos)) : null };
  for (const W of [5, 10, 20]) PO['l' + W] = pos && og.length ? anAvg(perGame(win(og, W), isPos)) : null;
  const qAll = og.flatMap(gm => gm.against.filter(isQual).map(l => ({ ...l, date: gm.date, teamAbbr: gm.opp, vol: V.f(l), v: val(l) })));
  const qualAvg = qAll.length ? anAvg(qAll.map(l => l.v)) : null;
  const oppHit = {}; for (const W of [5, 10, 20]) oppHit['l' + W] = rate(win(og, W).flatMap(gm => gm.against.filter(isQual).map(val)));
  const examples = qAll.slice(0, 10).map(l => ({ ...l, ok: graded(l.v) ? hit(l.v) : null }));
  // head-to-head (this season + 2 before)
  const h2hG = [...(REG.logs[`${sp}:${P.playerId}`]?.games || []), ...(AN.h2h[`${sp}:${P.playerId}`] || [])].filter(g => g.oppId === oppId).map(g => ({ g, l: C.log(g) })).filter(x => C.played(x.l))
    .sort((a, b) => String(b.g.date).localeCompare(String(a.g.date))).slice(0, 5).map(x => ({ date: x.g.date, home: x.g.home, v: val(x.l), vol: V.f(x.l) }));
  // environment: pace proxy (points in the opponent's games vs league) × (NBA) his projected minutes vs his average
  const sim = APP.simCache.get(`${sp}:${ev.eventId}`), mrow = sim ? [...(sim.players || [])].find(p => String(p.playerId) === P.playerId && p.mx) : null;
  const paceR = og.length >= 3 && lgAvg('total') ? anAvg(og.map(g => g.total)) / lgAvg('total') : null;
  const minR = mrow?.mx?.min && mrow.mx.minSeason ? mrow.mx.min / mrow.mx.minSeason : null;
  const envR = paceR === null && minR === null ? null : Math.pow(paceR ?? 1, C.alpha(mm)) * (minR ?? 1);
  // ---- favorability score in the OVER's view (Under = 100 − Over); each part 0-100, 50 = neutral
  const sh = (h, n, k) => n ? 100 * (h + k * 0.5) / (n + k) : null;
  const tR = T.season !== null && lgAvg('team') ? T.season / lgAvg('team') : null, qR = qualAvg !== null && lgAvg('qual') ? qualAvg / lgAvg('qual') : null;
  const rs = [tR, qR].filter(x => x !== null), defRatio = rs.length ? anAvg(rs) : null, kDef = og.length / (og.length + 4);
  const sc = x => clamp(50 + x * 250, 0, 100), pn = pos ? C.pos[pos] + 's' : 'players';
  const pl10 = rate(vals.slice(0, 10)), h2hR = rate(h2hG.map(x => x.v));
  const parts = [
    { k: 'Opponent defense vs his position', w: 30, v: defRatio !== null && og.length >= 3 ? sc((defRatio - 1) * kDef) : null },
    { k: `Comparable ${pn} vs this line (last 10)`, w: 25, rate: 1, v: oppHit.l10.n >= 3 ? sh(oppHit.l10.h, oppHit.l10.n, 4) : null },
    { k: 'His recent form at this line', w: 20, rate: 1, v: pl10.n >= 3 ? sh(pl10.h, pl10.n, 3) : null },
    { k: C.envLab, w: 15, v: envR !== null ? sc(envR - 1) : null },
    { k: 'Head-to-head history', w: 10, rate: 1, v: h2hR.n >= 2 ? sh(h2hR.h, h2hR.n, 2) : null }];
  for (const p of parts) if (p.rate && p.v !== null && side === 'U') p.v = 100 - p.v;   // hit rates were counted for the bet's side: store every part in the Over's view
  const avail = parts.filter(p => p.v !== null), wSum = avail.reduce((a, p) => a + p.w, 0);
  const over = wSum ? Math.round(avail.reduce((a, p) => a + p.w * p.v, 0) / wSum) : null;
  const conf = !wSum ? 'None' : wSum >= 90 && og.length >= (sp === 'NFL' ? 6 : 8) && qAll.length >= 12 ? 'High' : wSum >= 65 && og.length >= 4 ? 'Medium' : 'Low';
  return { sp, P, ev, oppId, oppAbbr, pos, pn, mm, bin, side, line, V, qualVol, og, T, PO, qualAvg, qN: qAll.length, oppHit, examples, all: qAll, h2hG, h2hR, vals, pl10, plSeason: rate(vals),
    pAvg: vals.length ? anAvg(vals.slice(0, 10)) : null, league, lg: { team: lgAvg('team'), pos: lgAvg('pos'), qual: lgAvg('qual') },
    rank: { team: rankOf('team', T.season), pos: rankOf('pos', PO.season), qual: rankOf('qual', qualAvg) }, paceR, minR, mrow, parts, over, conf, wSum, last: og[0]?.date || null };
}
const anLabel = s => s === null ? 'Insufficient data' : s >= 80 ? 'Very Favorable' : s >= 65 ? 'Favorable' : s >= 45 ? 'Neutral' : s >= 25 ? 'Unfavorable' : 'Very Unfavorable';
const anCol = s => s === null ? 'muted' : s >= 65 ? 'green' : s >= 45 ? 'amber' : 'rose';
const anF = (v, d = 1) => v === null || v === undefined ? '—' : (+v).toFixed(d);
const anFv = (A, v) => A.bin ? pct(v) : anF(v);   // a per-player value: % for yes/no props
function anSummary(A) {
  const C = AN_SP[A.sp], st = C.name[A.mm], pn = A.pn, s = [], over = A.over, lean = over === null ? null : over >= 55 ? 'Over' : over <= 45 ? 'Under' : null, bt = C.binTxt[A.mm];
  const d2 = A.bin ? 2 : 1;
  if (A.T.season !== null && A.rank.team) s.push(`${A.oppAbbr} allows ${anF(A.T.season, d2)} ${st} per game, ${A.rank.team.r <= A.rank.team.of / 3 ? 'one of the stingiest' : A.rank.team.r > A.rank.team.of * 2 / 3 ? 'one of the most generous' : 'around the middle'} in the league (#${A.rank.team.r} of ${A.rank.team.of} by fewest allowed; league average ${anF(A.lg.team, d2)}).`);
  if (A.qualAvg !== null && A.lg.qual !== null) s.push(`${pn[0].toUpperCase() + pn.slice(1)} with ${A.qualVol}+ ${A.V.lab} against them have ${A.bin ? `had a ${bt} ${pct(A.qualAvg)} of the time, vs ${pct(A.lg.qual)}` : `averaged ${anF(A.qualAvg)} ${st}, vs ${anF(A.lg.qual)}`} league-wide (${A.qN} player-games).`);
  if (A.oppHit.l10.n) s.push(`${A.oppHit.l10.h} of ${A.oppHit.l10.n} comparable ${pn} ${A.bin ? `had a ${bt}` : `went ${A.side === 'U' ? 'under' : 'over'} ${A.line}`} in ${A.oppAbbr}'s last ${Math.min(10, A.og.length)} games.`);
  if (A.pl10.n) s.push(`${A.P.playerName} has hit it in ${A.pl10.h} of his last ${A.pl10.n} games${A.pAvg !== null && !A.bin ? ` and averages ${anF(A.pAvg)} ${st} over that span` : ''}.`);
  if (A.T.l5 !== null && A.T.season && A.og.length >= 6) { const d = (A.T.l5 - A.T.season) / A.T.season; if (Math.abs(d) >= 0.08) s.push(`Trend: they've allowed ${anF(A.T.l5, d2)} over their last 5, ${d > 0 ? 'more' : 'less'} than their season average.`); }
  if (A.h2hR.n >= 2) s.push(`Against ${A.oppAbbr} he's hit it ${A.h2hR.h} of ${A.h2hR.n} times in recent seasons.`);
  s.push(over === null ? 'Not enough data yet to score this matchup.' : lean ? `Overall the data leans ${A.bin ? (lean === 'Over' ? 'Yes' : 'No') : lean} (${A.bin ? 'Yes' : 'Over'} score ${over}${A.bin ? '' : `, Under score ${100 - over}`}).` : `Overall the matchup looks neutral (${A.bin ? 'Yes' : 'Over'} score ${over}).`);
  return s.join(' ');
}
function anRankBar(rk, side) {
  if (!rk) return '<span class="muted">Insufficient data</span>';
  const f = (rk.r - 1) / Math.max(1, rk.of - 1), s = side === 'U' ? 1 - f : f, col = s >= 0.66 ? 'var(--green)' : s <= 0.33 ? 'var(--rose)' : 'var(--amber)';
  return `<svg viewBox="0 0 200 22" style="width:100%;max-width:240px;height:auto" role="img" aria-label="rank ${rk.r} of ${rk.of}"><defs><linearGradient id="anG" x1="0" x2="1"><stop offset="0" stop-color="var(--rose)"/><stop offset=".5" stop-color="var(--amber)"/><stop offset="1" stop-color="var(--green)"/></linearGradient></defs>
    <rect x="2" y="8" width="196" height="6" rx="3" fill="url(#anG)" opacity=".35" ${side === 'U' ? 'transform="matrix(-1 0 0 1 200 0)"' : ''}/><circle cx="${(4 + f * 192).toFixed(1)}" cy="11" r="6" fill="${col}"/></svg>
    <div class="xs muted" style="display:flex;justify-content:space-between;max-width:240px"><span>allows least</span><span>allows most</span></div>`;
}
function anTrend(A) {
  const gs = A.og.slice(0, 10).reverse(); if (gs.length < 3) return '<div class="xs muted">Insufficient data</div>';
  const vs = gs.map(gm => gm.against.reduce((a, l) => a + anVal(A.sp, l, A.mm), 0)), lg = A.lg.team ?? 0;
  const W = Math.max(280, Math.min(560, (PA.cw || 600) - 40)), H = 150, base = 115, top = 14, maxV = Math.max(...vs, lg) * 1.12 || 1, y = v => base - v / maxV * (base - top), n = vs.length, bw = Math.min(30, (W - 40) / n - 6);
  const fav = v => (A.side === 'U' ? v < lg : v > lg) ? 'var(--green)' : 'var(--rose)';
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto;color:currentColor" role="img" aria-label="${esc(A.oppAbbr)} allowed, last ${n} games">
    <line x1="24" x2="${W - 6}" y1="${base}" y2="${base}" stroke="var(--muted)" stroke-width=".5"/>
    ${vs.map((v, i) => { const cx = 30 + i * ((W - 40) / n) + (W - 40) / n / 2; return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, base - y(v)).toFixed(1)}" rx="3" fill="${fav(v)}" opacity=".85"/>
      <text x="${cx.toFixed(1)}" y="${(y(v) - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor">${fmtN(v)}</text>
      <text x="${cx.toFixed(1)}" y="${base + 13}" text-anchor="middle" font-size="9" fill="var(--muted)">${gs[i].home ? 'v' : '@'}${esc(String(gs[i].opp).slice(0, 4))}</text>
      <text x="${cx.toFixed(1)}" y="${base + 24}" text-anchor="middle" font-size="8" fill="var(--muted)">${esc(new Date(gs[i].date).toLocaleDateString([], { month: 'numeric', day: 'numeric' }))}</text>`; }).join('')}
    <line x1="24" x2="${W - 6}" y1="${y(lg).toFixed(1)}" y2="${y(lg).toFixed(1)}" stroke="var(--sky)" stroke-width="1.3" stroke-dasharray="5 4"/><text x="2" y="${(y(lg) + 3).toFixed(1)}" font-size="9" fill="var(--sky)">lg</text></svg>`;
}
function anCompare(A) {
  const rows = [[`${A.P.playerName} (last 10)`, A.pAvg], [`${A.oppAbbr} allows to ${A.pn} (${A.qualVol}+ ${A.V.lab})`, A.qualAvg], ['League avg, same group', A.lg.qual]].filter(x => x[1] !== null);
  if (!rows.length) return '<div class="xs muted">Insufficient data</div>';
  const mx = Math.max(...rows.map(x => x[1]), A.bin ? 0 : A.line) * 1.1 || 1;
  return `<div class="stack" style="gap:.35rem">${rows.map(([k, v], i) => `<div class="xs"><div class="row between"><span>${esc(k)}</span><b class="mono">${anFv(A, v)}</b></div>
    <div style="height:8px;background:#0f172a;border-radius:4px;overflow:hidden"><div style="width:${(v / mx * 100).toFixed(1)}%;height:100%;background:${i === 0 ? 'var(--sky)' : i === 1 ? (A.side === 'U' ? (v < A.lg.qual ? 'var(--green)' : 'var(--rose)') : (v > A.lg.qual ? 'var(--green)' : 'var(--rose)')) : 'var(--muted)'}"></div></div></div>`).join('')}
    ${A.bin ? '' : `<div class="xs muted">Line: ${A.side === 'U' ? 'Under' : 'Over'} ${A.line}</div>`}</div>`;
}
const anHR = (x, lab) => x.n ? `<div class="xs"><div class="row between"><span>${lab}</span><b class="mono ${x.h / x.n >= 0.6 ? 'green' : x.h / x.n <= 0.4 ? 'rose' : 'amber'}">${x.h}/${x.n} (${Math.round(x.h / x.n * 100)}%)</b></div>
  <div style="height:6px;background:#0f172a;border-radius:3px;overflow:hidden"><div style="width:${(x.h / x.n * 100).toFixed(0)}%;height:100%;background:${x.h / x.n >= 0.6 ? 'var(--green)' : x.h / x.n <= 0.4 ? 'var(--rose)' : 'var(--amber)'}"></div></div></div>`
  : `<div class="xs row between"><span>${lab}</span><span class="muted">Insufficient data</span></div>`;
function anHtml(A) {
  const C = AN_SP[A.sp], st = C.name[A.mm], pn = A.pn, one = A.pos ? C.pos[A.pos] : 'player', bt = C.binTxt[A.mm];
  const sideTxt = A.bin ? `${bt[0].toUpperCase() + bt.slice(1)} (Yes)` : `${A.side === 'U' ? 'Under' : 'Over'} ${A.line} ${st}`;
  const mySide = A.over === null ? null : A.side === 'U' ? 100 - A.over : A.over, other = A.over === null ? null : 100 - mySide;
  const tile = (lab, s) => `<div class="inset" style="padding:.5rem;text-align:center"><div class="xs muted">${lab}</div><div class="xl xb mono ${anCol(s)}">${s ?? '—'}</div><div class="xs ${anCol(s)}">${anLabel(s)}</div></div>`;
  const trend = A.T.l5 !== null && A.T.season && A.og.length >= 6 ? (d => Math.abs(d) < 0.05 ? '<span class="muted">steady</span>' : d > 0 ? `<span class="${A.side === 'U' ? 'rose' : 'green'}">▲ allowing more lately</span>` : `<span class="${A.side === 'U' ? 'green' : 'rose'}">▼ allowing less lately</span>`)((A.T.l5 - A.T.season) / A.T.season) : '<span class="muted">Insufficient data</span>';
  const nG = W => Math.min(W, A.og.length), d2 = A.bin ? 2 : 1;
  const cell = (v, W) => v === null ? '<span class="muted">—</span>' : `${anF(v, d2)}${W && A.og.length < W ? `<span class="muted"> (${A.og.length}g)</span>` : ''}`;
  const rk = x => x ? `#${x.r} of ${x.of}` : '<span class="muted">Insufficient data</span>';
  const fmtD = d => d ? new Date(d).toLocaleDateString([], { month: 'short', day: 'numeric', year: '2-digit' }) : '';
  const yn = v => v ? 'Yes' : 'No', colH = A.bin ? (A.sp === 'NFL' ? 'TD' : 'DD') : esc(st);
  return `<div class="stack" style="gap:.7rem">
    <div class="row between" style="flex-wrap:wrap;gap:.4rem"><div><div class="b">🔍 ${esc(A.P.playerName)} · ${esc(sideTxt)} vs ${esc(A.oppAbbr)}</div>
      <div class="xs muted">${A.pos ? esc(C.pos[A.pos]) : 'position unknown'} · ${A.og.length} ${esc(A.oppAbbr)} games this season · data through ${A.last ? fmtD(A.last) : '—'} (ESPN box scores)</div></div>
      <button type="button" class="xs" data-olanclose>Close ✕</button></div>
    ${A.og.length < 3 ? `<div class="banner bad xs">Insufficient data: only ${A.og.length} ${esc(A.oppAbbr)} box score${A.og.length === 1 ? '' : 's'} loaded this season.</div>` : ''}
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.5rem">
      ${tile(`Matchup score · ${A.bin ? 'Yes' : A.side === 'U' ? 'Under' : 'Over'} (this bet)`, mySide)}${A.bin ? '' : tile(`Matchup score · ${A.side === 'U' ? 'Over' : 'Under'}`, other)}
      <div class="inset" style="padding:.5rem;text-align:center"><div class="xs muted">Confidence</div><div class="b ${A.conf === 'High' ? 'green' : A.conf === 'Medium' ? 'amber' : 'rose'}">${A.conf}</div><div class="xs muted">${A.wSum}% of the score's data available</div></div>
    </div>
    <div class="xs muted">A matchup score rates how favorable the opponent and situation are for this side (50 = neutral). It is not a win probability.</div>
    <div class="an-grid">
      <div class="inset stack" style="gap:.35rem"><div class="xs b sky">Opponent allowance · ${esc(st)} (whole team)</div>
        <table class="xs"><tbody>
          <tr><td>Season avg allowed</td><td class="mono">${cell(A.T.season)}</td></tr>
          <tr><td>Last 5 / 10 / 20</td><td class="mono">${cell(A.T.l5, 5)} · ${cell(A.T.l10, 10)} · ${cell(A.T.l20, 20)}</td></tr>
          <tr><td>League average</td><td class="mono">${cell(A.lg.team)}</td></tr>
          <tr><td>Rank (1 = allows fewest)</td><td class="mono">${rk(A.rank.team)}</td></tr>
          <tr><td>Trend (last 5 vs season)</td><td>${trend}</td></tr></tbody></table>
        ${anRankBar(A.rank.team, A.side)}</div>
      <div class="inset stack" style="gap:.35rem"><div class="xs b sky">vs ${esc(pn)} (position-specific)</div>
        <table class="xs"><tbody>
          <tr><td>Allowed to all ${esc(pn)} / game</td><td class="mono">${cell(A.PO.season)}</td></tr>
          <tr><td>Last 5 / 10 / 20</td><td class="mono">${cell(A.PO.l5, 5)} · ${cell(A.PO.l10, 10)} · ${cell(A.PO.l20, 20)}</td></tr>
          <tr><td>League avg to ${esc(pn)}</td><td class="mono">${cell(A.lg.pos)}</td></tr>
          <tr><td>Rank vs ${esc(pn)}</td><td class="mono">${rk(A.rank.pos)}</td></tr>
          <tr><td>Per ${esc(one)} with ${A.qualVol}+ ${esc(A.V.lab)}</td><td class="mono">${A.qualAvg === null ? '<span class="muted">Insufficient data</span>' : anFv(A, A.qualAvg) + ` <span class="muted">(${A.qN})</span>`}</td></tr></tbody></table>
        ${anRankBar(A.rank.pos, A.side)}</div>
      <div class="inset stack" style="gap:.4rem"><div class="xs b sky">${A.bin ? `${bt[0].toUpperCase() + bt.slice(1)} rate` : `${A.side === 'U' ? 'Under' : 'Over'} ${A.line} hit rate`} vs ${esc(A.oppAbbr)}</div>
        <div class="xs muted">Comparable = ${esc(pn)} with ${A.qualVol}+ ${esc(A.V.lab)} against them</div>
        ${anHR(A.oppHit.l5, `Comparable, last ${nG(5)} games`)}${anHR(A.oppHit.l10, `Comparable, last ${nG(10)} games`)}${anHR(A.oppHit.l20, `Comparable, last ${nG(20)} games`)}
        ${anHR(A.pl10, `${esc(A.P.playerName)}, his last ${A.pl10.n}`)}${anHR(A.plSeason, `${esc(A.P.playerName)}, season`)}</div>
      <div class="inset stack" style="gap:.35rem"><div class="xs b sky">His average vs what ${esc(A.oppAbbr)} allows</div>${anCompare(A)}</div>
    </div>
    <div class="inset"><div class="xs b sky" style="margin-bottom:.3rem">${esc(A.oppAbbr)} ${esc(st)} allowed, last ${Math.min(10, A.og.length)} games <span class="muted">(dashed = league avg; green = good for this bet)</span></div>${anTrend(A)}</div>
    <div class="an-grid">
      <div class="inset"><div class="xs b sky" style="margin-bottom:.3rem">Recent ${esc(pn)} vs ${esc(A.oppAbbr)} (${A.qualVol}+ ${esc(A.V.lab)})</div>
        ${A.examples.length ? `<div class="table-wrap"><table class="xs"><thead><tr><th>Date</th><th>Player</th><th>${esc(A.V.lab)}</th><th>${colH}</th><th></th></tr></thead><tbody>${A.examples.map(l => `<tr><td class="mono">${fmtD(l.date)}</td><td>${esc(l.name)} <span class="muted">${esc(l.teamAbbr)}</span></td><td class="mono">${Math.round(l.vol)}</td><td class="mono">${A.bin ? yn(l.v) : fmtN(l.v)}</td><td>${l.ok === null ? '<span class="muted">push</span>' : l.ok ? '<span class="green">✓</span>' : '<span class="rose">✗</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="xs muted">Insufficient data</div>'}</div>
      <div class="inset"><div class="xs b sky" style="margin-bottom:.3rem">${esc(A.P.playerName)} vs ${esc(A.oppAbbr)} (last 5 meetings, 3 seasons)</div>
        ${A.h2hG.length ? `<table class="xs"><thead><tr><th>Date</th><th>${esc(A.V.lab)}</th><th>${colH}</th><th></th></tr></thead><tbody>${A.h2hG.map(x => `<tr><td class="mono">${fmtD(x.date)} ${x.home === false ? '@' : ''}</td><td class="mono">${Math.round(x.vol)}</td><td class="mono">${A.bin ? yn(x.v) : fmtN(x.v)}</td><td>${!A.bin && x.v === A.line ? '<span class="muted">push</span>' : (A.side === 'U' ? x.v < A.line : x.v > A.line) ? '<span class="green">✓</span>' : '<span class="rose">✗</span>'}</td></tr>`).join('')}</tbody></table>
          <div class="xs" style="margin-top:.3rem">Avg <b class="mono">${anFv(A, anAvg(A.h2hG.map(x => x.v)))}</b> · hit <b class="mono">${A.h2hR.h}/${A.h2hR.n}</b></div>` : '<div class="xs muted">No games against them in the last 3 seasons.</div>'}</div>
    </div>
    <div class="inset"><div class="xs b sky" style="margin-bottom:.25rem">Matchup summary</div><div class="xs">${esc(anSummary(A))}</div></div>
    <details class="xs"><summary class="muted">How the score is built ▾</summary><table class="xs" style="margin-top:.3rem"><tbody>${A.parts.map(p => { const v = p.v === null ? null : A.side === 'U' ? 100 - p.v : p.v; return `<tr><td>${esc(p.k)}</td><td class="mono">${p.w}%</td><td class="mono ${anCol(v)}">${v === null ? 'no data (weight shared out)' : Math.round(v)}</td></tr>`; }).join('')}</tbody></table>
      <div class="muted" style="margin-top:.25rem">Each part is 0-100 for this side (50 = neutral); missing parts' weights are shared among the rest. Rates are pulled toward 50% when the sample is small. ${A.paceR !== null ? `Pace proxy: ${esc(A.oppAbbr)} games average ${anF(A.paceR * 100, 0)}% of the league's points per game.` : ''} ${A.minR !== null ? `Projected minutes ${anF(A.mrow.mx.min)} vs his ${anF(A.mrow.mx.minSeason)} average.` : ''}</div></details>
  </div>`;
}
// compact Analyze view: the essentials on one screen, full breakdown one tap away
function anCompact(A, r) {
  const pj = olProj(r), C = AN_SP[A.sp], st = C.name[A.mm], my = A.over === null ? null : A.side === 'U' ? 100 - A.over : A.over;
  const sideTxt = A.bin ? `${C.binTxt[A.mm][0].toUpperCase() + C.binTxt[A.mm].slice(1)} (Yes)` : `${A.side === 'U' ? 'Under' : 'Over'} ${A.line} ${st}`;
  const tile = (lab, val, sub, cls = '') => `<div class="an-tile"><span>${lab}</span><b class="mono ${cls}">${val}</b><i>${sub}</i></div>`;
  const rk = A.rank.pos || A.rank.team, f = rk ? (rk.r - 1) / Math.max(1, rk.of - 1) : null, rkCls = f === null ? 'muted' : (A.side === 'U' ? 1 - f : f) >= 0.66 ? 'green' : (A.side === 'U' ? 1 - f : f) <= 0.33 ? 'rose' : 'amber';
  const oh = A.oppHit.l10, ohR = oh.n ? oh.h / oh.n : null, pl = A.pl10, plR = pl.n ? pl.h / pl.n : null;
  const rc = x => x === null ? 'muted' : x >= 0.6 ? 'green' : x <= 0.4 ? 'rose' : 'amber';
  const projV = A.bin ? (pj?.binP ?? null) : (pj?.mean ?? null), projGood = projV === null ? null : A.bin ? projV >= 0.5 : A.side === 'U' ? projV < A.line : projV > A.line;
  const sum = anSummary(A).split(/(?<=\.)\s+/);
  return `<div class="stack" style="gap:.55rem">
    <div class="row between" style="gap:.4rem;flex-wrap:wrap"><div><b>🔍 ${esc(A.P.playerName)}</b> <span class="xs muted">${esc(sideTxt)} vs ${esc(A.oppAbbr)}${A.pos ? ' · ' + esc(C.pos[A.pos]) : ''}</span></div>
      <button type="button" class="xs" data-olanclose>Close ✕</button></div>
    <div class="an-tiles">
      ${tile('Matchup score', my ?? '—', anLabel(my), anCol(my))}
      ${tile('Model proj', projV === null ? '—' : A.bin ? pct(projV) : fmtN(Math.round(projV * 10) / 10), A.bin ? 'chance' : projV === null ? 'no projection' : `${projV - A.line > 0 ? '+' : ''}${(projV - A.line).toFixed(1)} vs line`, projGood === null ? 'muted' : projGood ? 'green' : 'rose')}
      ${tile(`${esc(A.oppAbbr)} vs ${A.pos ? esc(C.pos[A.pos]) + 's' : 'pos'}`, rk ? `#${rk.r}` : '—', rk ? `of ${rk.of} · 1 = stingiest` : 'insufficient data', rkCls)}
      ${tile('Similar players', ohR === null ? '—' : Math.round(ohR * 100) + '%', oh.n ? `${oh.h}/${oh.n} vs ${esc(A.oppAbbr)}` : 'insufficient data', rc(ohR))}
      ${tile('His last ' + (pl.n || 10), plR === null ? '—' : Math.round(plR * 100) + '%', pl.n ? `${pl.h}/${pl.n} hit` : 'no games', rc(plR))}
    </div>
    <div class="xs">${esc(sum.slice(0, 2).join(' '))} <b>${esc(sum[sum.length - 1])}</b></div>
    <details class="xs an-more"><summary class="muted">Full breakdown: defense tables, trend chart, similar players, head-to-head ▾</summary><div style="margin-top:.5rem">${anHtml(A).replace(/<button type="button" class="xs" data-olanclose>Close ✕<\/button>/, '')}</div></details>
    <div class="xs muted">Matchup score rates the opponent and situation for this side (50 = neutral). Not a win probability. Data through ${A.last ? esc(new Date(A.last).toLocaleDateString([], { month: 'short', day: 'numeric' })) : '—'}.</div>
  </div>`;
}
function anPaint() {
  const box = document.querySelector('#olBody .an-box'); if (!box) return;
  const r = OL.rows.find(x => x.id === AN.open); if (!r) return;
  const A = AN.res.get(r.id);
  box.innerHTML = A?.err ? `<div class="xs amber">${esc(A.err)}</div><div style="text-align:right"><button type="button" class="xs" data-olanclose>Close ✕</button></div>`
    : A ? anHtml(A) : `<div class="xs muted">${esc(AN.msg || `Loading ${r.player}'s matchup…`)}</div><div style="text-align:right"><button type="button" class="xs" data-olanclose>Close ✕</button></div>`;
}
// the model's projections for one outlier player (all his markets in tonight's sim), card market first
const OL_PROJ_KEYS = { NBA: [['nba_pts', 'PTS'], ['nba_reb', 'REB'], ['nba_ast', 'AST'], ['nba_3pm', '3PM'], ['nba_stl', 'STL'], ['nba_blk', 'BLK'], ['nba_pra', 'PRA']],
  NFL: [['pass_yds', 'Pass Yds'], ['pass_td', 'Pass TD'], ['rush_yds', 'Rush Yds'], ['rec', 'Rec'], ['rec_yds', 'Rec Yds']] };
// which projected stats a market is built from (all of them get highlighted on the card)
const OL_PROJ_REL = { nba_pra: ['nba_pts', 'nba_reb', 'nba_ast', 'nba_pra'], nba_pr: ['nba_pts', 'nba_reb', 'nba_pr'], nba_pa: ['nba_pts', 'nba_ast', 'nba_pa'], nba_ra: ['nba_reb', 'nba_ast', 'nba_ra'],
  nba_dd: ['nba_pts', 'nba_reb', 'nba_ast', 'nba_stl', 'nba_blk'], rush_rec_yds: ['rush_yds', 'rec_yds', 'rush_rec_yds'] };
function olProj(r) {
  if (!r.pid || !r.mm) return null;
  const rows = [];
  for (const sim of APP.simCache.values()) { if (sim.ev?.sport !== r.sport || !sim.players) continue;
    for (const x of [...sim.players, ...(sim.players.derived || [])]) if (String(x.playerId) === String(r.pid)) rows.push(x); }
  if (!rows.length) return null;
  const by = m => rows.find(x => x.market === m && x.mean > 0), me = by(r.mm), bin = rows.find(x => x.market === r.mm && x.binary);
  const keys = [...(OL_PROJ_KEYS[r.sport] || [])];
  const extra = { nba_pr: 'P+R', nba_pa: 'P+A', nba_ra: 'R+A', rush_rec_yds: 'R+R Yds' }[r.mm]; if (extra && !keys.some(k => k[0] === r.mm)) keys.push([r.mm, extra]);
  const stats = keys.map(([m, lab]) => ({ m, lab, v: by(m)?.mean })).filter(x => x.v > 0 && (r.sport !== 'NFL' || x.v >= 0.5 || x.m === r.mm));
  return { mean: me?.mean ?? null, binP: bin?.prob ?? null, stats, mins: rows.find(x => x.mx?.min)?.mx?.min ?? null };
}
// full projection table for an outlier card: every projected stat with an 80% range, season and last-5 averages,
// the stats the bet is built from highlighted, and milestone chances (double-double, 20+/30+ points, anytime TD)
const OL_FULL_KEYS = { NBA: [['nba_pts', 'Points'], ['nba_reb', 'Rebounds'], ['nba_ast', 'Assists'], ['nba_3pm', 'Threes'], ['nba_stl', 'Steals'], ['nba_blk', 'Blocks'], ['nba_pra', 'Pts+Reb+Ast'], ['nba_pr', 'Pts+Reb'], ['nba_pa', 'Pts+Ast'], ['nba_ra', 'Reb+Ast']],
  NFL: [['pass_yds', 'Pass yds'], ['pass_cmp', 'Completions'], ['pass_att', 'Pass att'], ['pass_td', 'Pass TD'], ['pass_int', 'Interceptions'], ['rush_yds', 'Rush yds'], ['rush_att', 'Carries'], ['rec', 'Receptions'], ['rec_yds', 'Rec yds'], ['rush_rec_yds', 'Rush+Rec yds']] };
function olProjFull(r) {
  if (!r.pid) return null;
  const rows = [];
  for (const sim of APP.simCache.values()) { if (sim.ev?.sport !== r.sport || !sim.players) continue;
    for (const x of [...sim.players, ...(sim.players.derived || [])]) if (String(x.playerId) === String(r.pid)) rows.push(x); }
  if (!rows.length) return null;
  const rel = OL_PROJ_REL[r.mm] || [r.mm], st = [];
  for (const [m, lab] of OL_FULL_KEYS[r.sport] || []) {
    const x = rows.find(y => y.market === m && !y.binary && y.mean > 0); if (!x || (r.sport === 'NFL' && x.mean < 0.5 && m !== r.mm)) continue;
    // counting stats (threes, steals, blocks, TDs, small means): Poisson 10th–90th percentiles; others: normal ± 1.28 effective SD
    const pois = x.dist === 'poisson' || x.mean < 4;
    const pq = (mu, q) => { let k = 0, p = Math.exp(-mu), c = p; while (c < q && k < 200) { k++; p *= mu / k; c += p; } return k; };
    const sd = sdEff(x), lo = pois ? pq(x.mean, 0.1) : Math.max(0, x.mean - 1.2816 * sd), hi = pois ? pq(x.mean, 0.9) : x.mean + 1.2816 * sd;
    const lg = logAll(r.sport, r.pid, m) || [], vs = lg.map(g => g.v).filter(v => Number.isFinite(v));
    st.push({ m, lab, mean: x.mean, lo, hi, szn: vs.length ? anAvg(vs) : null, l5: vs.length ? anAvg(vs.slice(0, 5)) : null, n: vs.length, on: rel.includes(m), me: m === r.mm, row: x, pois });
  }
  const ms = rows.filter(x => x.binary && x.prob !== undefined).map(x => ({ lab: x.label, p: x.prob, on: x.market === r.mm }));
  const me = st.find(x => x.me), pl = me && r.line !== null && r.side !== 'Yes' ? probAtLine(me.row, r.line) : null;
  return { st, ms, pl, mins: rows.find(x => x.mx?.min)?.mx || null };
}
function olProjHtml(r) {
  const F = olProjFull(r); if (!F || !F.st.length) return '';
  const f1 = v => v === null ? '—' : (Math.round(v * 10) / 10).toFixed(1), open = STORE.olProjOpen !== false;
  const mx = F.mins, me = F.st.find(x => x.me);
  const head = me && r.side !== 'Yes' ? `<b class="mono sky">${f1(me.mean)}</b> <span class="mono ${(r.side === 'U' ? me.mean < r.line : me.mean > r.line) ? 'green' : 'rose'}">${me.mean - r.line > 0 ? '+' : ''}${(me.mean - r.line).toFixed(1)} vs ${r.line}</span>` : '';
  return `<details class="ol-full" ${open ? 'open' : ''} data-olproj><summary><span>📊 Model projection</span>${head}<span class="ol-chev">▾</span></summary>
    <table class="ol-ptbl"><thead><tr><th>Stat</th><th>Proj</th><th>80% range</th><th>Season</th><th>L5</th></tr></thead><tbody>
      ${F.st.map(x => `<tr class="${x.on ? 'on' : ''}"><td>${esc(x.lab)}</td><td class="mono b">${f1(x.mean)}</td><td class="mono muted">${x.pois ? `${x.lo}–${x.hi}` : `${f1(x.lo)}–${f1(x.hi)}`}</td>
        <td class="mono ${x.szn === null ? 'muted' : x.szn >= x.mean ? '' : ''}">${f1(x.szn)}</td><td class="mono ${x.l5 === null ? 'muted' : x.l5 > x.mean * 1.1 ? 'green' : x.l5 < x.mean * 0.9 ? 'rose' : ''}">${f1(x.l5)}</td></tr>`).join('')}
      ${mx?.min ? `<tr><td>Minutes</td><td class="mono b">${f1(mx.min)}</td><td class="mono muted"></td><td class="mono">${f1(mx.minSeason ?? null)}</td><td></td></tr>` : ''}
    </tbody></table>
    ${F.pl ? `<div class="xs" style="margin-top:.3rem">At ${r.line}: <b class="${r.side === 'O' ? 'sky' : ''}">Over ${pct(F.pl.over)}</b> · <b class="${r.side === 'U' ? 'sky' : ''}">Under ${pct(F.pl.under)}</b>${F.pl.push > 0.005 ? ` · push ${pct(F.pl.push)}` : ''} <span class="muted">(model)</span></div>` : ''}
    ${F.ms.length ? `<div class="ol-ms">${F.ms.map(x => `<span class="${x.on ? 'on' : ''}"><i>${esc(x.lab)}</i>${pct(x.p)}</span>`).join('')}</div>` : ''}
    <div class="muted" style="font-size:.64rem;margin-top:.25rem">80% range = where the model expects the stat 8 times in 10 · L5 green/red = running hot/cold vs the projection</div>
  </details>`;
}
async function anOpen(id) {
  const r = OL.rows.find(x => x.id === id); if (!r) return;
  AN.open = id; AN.msg = ''; renderOutliers();
  document.querySelector('#olBody .an-box')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });   // opens right under the card, no jump to the top
  const k = `${id}|${BOX.ver}`; if (AN.res.get(id)?.k === k) return anPaint();
  AN.res.delete(id);
  try {
    const who = anPlayer(r);
    await Promise.all([anEnsureLeague(r.sport), who?.P ? anEnsureLogs(r.sport, who.P.playerId) : null]);
    const A = anCompute(r); A.k = `${id}|${BOX.ver}`; AN.res.set(id, A);
  } catch (e) { AN.res.set(id, { err: `Couldn't load the matchup data (${e.message || 'network'}). Try again.` }); }
  if (AN.open === id) anPaint();
}
/* =====================================================================
   🧪 TESTING — player prop explorer (NBA): filter the player's game log (seasons, sample, splits,
   opponent-rank bands, player-stat minimums) and see the hit rate, avg/median, diff vs the line,
   similar players vs tonight's opponent and the full matchup panel. All data: ESPN game logs + box scores.
   ===================================================================== */
const TS = { busy: false, msg: '', loaded: false, page: 0, cw: 0, acc: new Set(['season']) };
const tsAcc = k => `class="ts-acc ${TS.acc.has(k) ? 'open' : ''}" data-acc="${k}"`;
const TS_MKS = {};
TS_MKS.NBA = [
  ['pts', 'Points', l => l.pts, 'nba_pts'], ['reb', 'Rebounds', l => l.reb, 'nba_reb'], ['ast', 'Assists', l => l.ast, 'nba_ast'], ['tpm', 'Threes', l => l.tpm, 'nba_3pm'],
  ['pra', 'Pts+Reb+Ast', l => l.pts + l.reb + l.ast, 'nba_pra'], ['pr', 'Pts+Reb', l => l.pts + l.reb, 'nba_pr'], ['pa', 'Pts+Ast', l => l.pts + l.ast, 'nba_pa'], ['ra', 'Reb+Ast', l => l.reb + l.ast, 'nba_ra'],
  ['blk', 'Blocks', l => l.blk, 'nba_blk'], ['stl', 'Steals', l => l.stl, 'nba_stl'], ['sb', 'Stl+Blk', l => l.stl + l.blk, null], ['to', 'Turnovers', l => l.to, null],
  ['fta', 'FT Attempted', l => l.fta, null], ['fga', 'FG Attempted', l => l.fga, null], ['tpa', '3PT Attempted', l => l.tpa, null],
  ['dd', 'Double Double', l => ['pts', 'reb', 'ast', 'blk', 'stl'].filter(k => l[k] >= 10).length >= 2 ? 1 : 0, 'nba_dd'], ['td', 'Triple Double', l => ['pts', 'reb', 'ast', 'blk', 'stl'].filter(k => l[k] >= 10).length >= 3 ? 1 : 0, null]];
TS_MKS.NFL = [
  ['cyd', 'Rec Yds', l => l.cyd, 'rec_yds', 'RB WR TE'], ['rec', 'Receptions', l => l.rec, 'rec', 'RB WR TE'], ['tgt', 'Targets', l => l.tgt, null, 'RB WR TE'], ['ryd', 'Rush Yds', l => l.ryd, 'rush_yds', 'QB RB WR'], ['car', 'Carries', l => l.car, 'rush_att', 'QB RB'],
  ['rry', 'Rush+Rec Yds', l => l.ryd + l.cyd, 'rush_rec_yds', 'RB WR TE'], ['pyd', 'Pass Yds', l => l.pyd, 'pass_yds', 'QB'], ['ptd', 'Pass TDs', l => l.ptd, 'pass_td', 'QB'], ['cmp', 'Completions', l => l.cmp, 'pass_cmp', 'QB'],
  ['att', 'Pass Attempts', l => l.att, 'pass_att', 'QB'], ['int', 'Interceptions', l => l.int, 'pass_int', 'QB'], ['pry', 'Pass+Rush Yds', l => l.pyd + l.ryd, null, 'QB'], ['atd', 'Anytime TD', l => (l.rtd || 0) + (l.ctd || 0) > 0 ? 1 : 0, 'anytime_td', 'QB RB WR TE']];
// NFL: only the markets that fit the player's position (a running back has no passing yards)
const tsMkFits = (m, grp) => tsSp() !== 'NFL' || !m[4] || !grp || m[4].split(' ').includes(grp);
const tsSp = () => (tsF().sp === 'NFL' ? 'NFL' : 'NBA');
const TS_MK_ = () => TS_MKS[tsSp()];
const tsMk = k => TS_MK_().find(m => m[0] === k) || TS_MK_()[0];
const tsBin = k => k === 'dd' || k === 'td' || k === 'atd';
// box-score value of a market for an opposing player line (for defense ranks); NBA markets the box doesn't carry fall back to points
const tsBoxVal = (k, l) => { const v = tsMk(k)[2](l); return Number.isFinite(v) ? v : 0; };
// NBA seasons "26/27"; NFL seasons by start year "2026"
const tsSeasonOf = d => { const x = new Date(d);
  if (tsSp() === 'NFL') return String(x.getMonth() >= 6 ? x.getFullYear() : x.getFullYear() - 1);
  const y = x.getMonth() >= 8 ? x.getFullYear() : x.getFullYear() - 1; return `${String(y % 100).padStart(2, '0')}/${String((y + 1) % 100).padStart(2, '0')}`; };
const tsCurSeason = () => tsSeasonOf(new Date());
const tsF = () => (STORE.ts ||= { sp: 'NBA', game: '', pid: '', mk: 'pts', side: 'O', line: null, ft: 'sug', mode: 'avg', f: {} });
// workload used for "comparable" games: NBA minutes; NFL pass attempts / carries / targets / touches for the market
const tsWk = () => { if (tsSp() === 'NBA') return { f: l => l.min, lab: 'min', short: 'm', k: 0.75, floor: 15, nba: true };
  const m = tsMk(tsF().mk), V = m[0] === 'pry' ? { f: l => l.att + l.car, lab: 'pass att + carries', k: 0.6, floor: 15 } : AN_SP.NFL.vol(m[3] || (m[0] === 'tgt' ? 'rec' : 'rush_rec_yds'));
  return { f: V.f, lab: V.lab, k: V.k, floor: V.floor, short: { 'pass att': ' att', carries: ' car', targets: ' tgt', touches: ' tch', 'pass att + carries': ' plays' }[V.lab] || '' }; };
function tsLine(g) {
  const f = k => statFrom(g.names, g.stats, k) ?? 0;
  const head = { date: g.date, opp: g.opp, oppId: g.oppId, home: g.home, res: String(g.res || '').charAt(0).toUpperCase(), season: tsSeasonOf(g.date) };
  if (tsSp() === 'NFL') { const l = { ...head, ...AN_SP.NFL.log(g) }; l.played = AN_SP.NFL.played(l); return l; }
  return { ...head, played: f(['minutes']) > 0,
    min: f(['minutes']), pts: f(['points']), reb: f(['totalRebounds', 'rebounds']), ast: f(['assists']), tpm: f(['threePointFieldGoalsMade']), tpa: f(['threePointFieldGoalsAttempted']),
    fgm: f(['fieldGoalsMade']), fga: f(['fieldGoalsAttempted']), fta: f(['freeThrowsAttempted']), blk: f(['blocks']), stl: f(['steals']), to: f(['turnovers']), pf: f(['fouls']) };
}
// every game in the last 3 seasons with rest days
function tsGames(pid) {
  const seen = new Set(), all = [], sp = tsSp(), W = tsWk();
  for (const g of [...(REG.logs[`${sp}:${pid}`]?.games || []), ...(AN.h2h[`${sp}:${pid}`] || [])]) { const k = g.date + g.oppId; if (seen.has(k) || !g.date) continue; seen.add(k); const l = tsLine(g); if (l.played) { l.wk = W.f(l) || 0; all.push(l); } }
  all.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  for (let i = 0; i < all.length; i++) { const nx = all[i + 1], gap = nx ? scGap(scDay(all[i].date), scDay(nx.date)) - 1 : null; all[i].rest = gap === null || gap > 20 ? null : gap; }   // ET days; opener / after a long break = no rest value
  return all;
}
// this season's opponent ranks (1 = allows the fewest) from every team's box scores
function tsRanks(k, pos) {
  const sp = tsSp(), sum = (gs, key) => anAvg(gs.map(gm => gm.against.reduce((a, l) => a + (l[key] || 0), 0)));
  const rows = anTeams(sp).map(tid => { const gs = anGames(sp, tid); if (gs.length < 3) return null;
    const per = f => anAvg(gs.map(gm => gm.against.filter(f).reduce((a, l) => a + tsBoxVal(k, l), 0)));
    const o = { tid, dvp: pos ? per(l => l.pos === pos) : per(() => true), pts: anAvg(gs.map(g => g.pa)), pace: anAvg(gs.map(g => g.total)) };
    if (sp === 'NFL') { o.pyd = sum(gs, 'pyd'); o.ryd = sum(gs, 'ryd'); } else { o.tpm = sum(gs, 'tpm'); o.reb = sum(gs, 'reb'); }
    return o;
  }).filter(Boolean);
  const out = {};
  for (const [key] of tsRK()) { const xs = rows.map(r => r[key]).sort((a, b) => a - b); out[key] = Object.fromEntries(rows.map(r => [r.tid, { r: xs.filter(x => x < r[key] - 1e-9).length + 1, v: r[key], of: rows.length }])); }
  return out;
}
const tsRK = () => tsSp() === 'NFL' ? [['dvp', 'Def vs Position'], ['pts', 'Opp Pts Allowed'], ['pace', 'Opp Game Total'], ['pyd', 'Opp Pass Yds Allowed'], ['ryd', 'Opp Rush Yds Allowed']]
  : [['dvp', 'Def vs Position'], ['pts', 'Opp Pts Allowed'], ['pace', 'Opp Pace'], ['tpm', 'Opp 3PM Allowed'], ['reb', 'Opp Reb Allowed']];
const tsStatMins = () => tsSp() === 'NFL' ? [['minAtt', 'att', 'Pass att'], ['minCar', 'car', 'Carries'], ['minTgt', 'tgt', 'Targets'], ['minRec', 'rec', 'Receptions']] : [['minMin', 'min', 'Min'], ['minFga', 'fga', 'FGA'], ['min3pa', 'tpa', '3PA'], ['minFta', 'fta', 'FTA']];
function tsFilter(G, X) {
  const f = tsF().f, cur = tsCurSeason(), seasons = f.seasons?.length ? f.seasons : [cur];
  let gs = G.filter(g => seasons.includes(g.season));
  if (f.h2h) gs = gs.filter(g => g.oppId === X.oppId);
  if (f.home) gs = gs.filter(g => f.home === 'home' ? g.home === true : g.home === false);
  if (f.res) gs = gs.filter(g => g.res === f.res);
  if (f.rest !== undefined && f.rest !== null && f.rest !== '') gs = gs.filter(g => g.rest !== null && tsRestOk(g.rest, f.rest));
  if (f.minutes && X.avgWk) gs = gs.filter(g => g.wk >= (tsSp() === 'NFL' ? 0.75 * X.avgWk : X.avgWk - 4));
  for (const [k, key] of tsStatMins()) if (f[k] > 0) gs = gs.filter(g => g[key] >= f[k]);
  for (const [key] of tsRK()) if (f['rk_' + key] && X.ranks?.[key]?.[X.oppId]) { const me = X.ranks[key][X.oppId].r; gs = gs.filter(g => { const o = X.ranks[key][g.oppId]; return o && Math.abs(o.r - me) <= 5; }); }
  const n = f.sample === 'max' || !f.sample ? gs.length : +f.sample;
  return gs.slice(0, n);
}
// rest buckets — NBA: back-to-back / 1 day / 2+; NFL: short week (≤4 days off) / normal / extra rest (after a bye)
const tsRestOk = (r, b) => b === '0' ? r === 0 : b === '1' ? r === 1 : b === '2' ? r >= 2 : b === 's' ? r <= 4 : b === 'n' ? r >= 5 && r <= 7 : b === 'l' ? r >= 8 : true;
function tsAvgMap(sp, mk) {
  const key = `${sp}|${mk}|${BOX.ver}`; if (TS.avgKey === key) return TS.avgMap;
  const t0 = AN_SP[sp].start().getTime(), acc = {}, f = tsMk(mk)[2];
  for (const [k, b] of Object.entries(boxCache())) { if (!k.startsWith(sp + ':') || !b.pl || (b.date && new Date(b.date).getTime() < t0)) continue;   // this season only
    for (const a of b.pl) { const l = AN_SP[sp].line(a), v = f(l); if (!Number.isFinite(v)) continue; const o = (acc[l.id] ||= { s: 0, n: 0 }); o.s += v; o.n++; } }
  for (const o of Object.values(acc)) o.avg = o.s / o.n;
  TS.avgKey = key; TS.avgMap = acc; return acc;
}
const tsMed = xs => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function tsStats(vals, line, side, bin) {
  const hit = v => bin ? v >= 1 : side === 'U' ? v < line : v > line, g = vals.filter(v => bin || v !== line);
  const avg = anAvg(vals), med = tsMed(vals);
  return { n: vals.length, h: g.filter(hit).length, gn: g.length, avg, med, diff: bin || avg === null ? null : avg - line, diffP: bin || avg === null || !line ? null : (avg - line) / line };
}
function tsCtx() {
  const S = tsF(), sp = tsSp(), evs = [...REG.events.values()].filter(e => e.sport === sp && e.state === 'pre' && gameMatches(e)).sort((a, b) => new Date(a.start) - new Date(b.start));
  const ev = evs.find(e => e.eventId === S.game) || evs[0]; if (!ev) return { evs };
  const players = [...REG.players.values()].filter(p => p.sport === sp && (String(p.teamId) === String(ev.homeTeamId) || String(p.teamId) === String(ev.awayTeamId)) && (sp !== 'NFL' || ['QB', 'RB', 'WR', 'TE'].includes(p.group)));
  const sim = APP.simCache.get(`${sp}:${ev.eventId}`), m = tsMk(S.mk);
  const fallbackMkt = sp === 'NFL' ? ({ tgt: 'rec', pry: 'pass_yds' }[m[0]] || 'rec_yds') : 'nba_pts';
  const rowOf = pid => sim?.players?.find(r => String(r.playerId) === String(pid) && r.market === (m[3] || fallbackMkt));
  players.sort((a, b) => (rowOf(b.playerId)?.mean ?? -1) - (rowOf(a.playerId)?.mean ?? -1) || a.playerName.localeCompare(b.playerName));
  const qp = gameQ().length >= 3 ? players.find(p => normQ(p.playerName).includes(normQ(gameQ()))) : null;   // searching a player picks him
  const P = players.find(p => p.playerId === S.pid) || qp || players[0];
  if (!P) return { evs, ev, players };
  const home = String(ev.homeTeamId) === String(P.teamId), row = m[3] ? rowOf(P.playerId) : null;
  const book = row ? STORE.propBook[row.id] : null;
  return { evs, ev, players, P, home, oppId: String(home ? ev.awayTeamId : ev.homeTeamId), oppAbbr: home ? ev.awayAbbr : ev.homeAbbr, teamAbbr: home ? ev.homeAbbr : ev.awayAbbr, row, book, m, sim };
}
function tsChart(gs, line, side, bin) {
  const games = [...gs].reverse(), n = games.length; if (!n) return '<div class="xs muted" style="padding:1rem 0">No games match these filters.</div>';
  const vals = games.map(g => g.v), avg = anAvg(vals);
  const W = Math.max(n * 28 + 40, Math.min(Math.max(300, (TS.cw || 700) - 30), 1100)), H = 210, top = 18, base = 165, maxV = Math.max(...vals, bin ? 1 : line, avg) * 1.12 || 1;
  const y = v => base - v / maxV * (base - top), bw = Math.min(34, (W - 40) / n - 6);
  const hit = v => bin ? v >= 1 : side === 'U' ? v < line : v > line;
  const grid = [0.25, 0.5, 0.75, 1].map(t => `<line x1="24" x2="${W - 6}" y1="${(base - t * (base - top)).toFixed(1)}" y2="${(base - t * (base - top)).toFixed(1)}" stroke="#1f2937" stroke-width=".6"/>`).join('');
  return `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" style="width:100%;min-width:${Math.min(W, n * 28 + 40)}px;max-width:${W}px;height:auto;color:currentColor" role="img" aria-label="Game log vs line">
    <defs><linearGradient id="tsGg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#047857"/></linearGradient><linearGradient id="tsGr" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fb7185"/><stop offset="1" stop-color="#9f1239"/></linearGradient></defs>
    ${grid}<line x1="24" x2="${W - 6}" y1="${base}" y2="${base}" stroke="var(--muted)" stroke-width=".5"/>
    ${games.map((g, i) => { const cx = 30 + i * ((W - 40) / n) + (W - 40) / n / 2, v = g.v, col = !bin && v === line ? 'var(--muted)' : hit(v) ? 'url(#tsGg)' : 'url(#tsGr)', hh = bin ? (v ? base - top : 4) : Math.max(1, base - y(v));
      return `<g><title>${esc(new Date(g.date).toLocaleDateString())} ${g.home ? 'vs' : '@'} ${esc(g.opp)} · ${Math.round(g.wk)} ${esc(tsWk().lab)} · ${bin ? (v ? 'Yes' : 'No') : fmtN(v)}</title><rect x="${(cx - bw / 2).toFixed(1)}" y="${(base - hh).toFixed(1)}" width="${bw.toFixed(1)}" height="${hh.toFixed(1)}" rx="4" fill="${col}"/>
      <text x="${cx.toFixed(1)}" y="${(base - hh - 4).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="currentColor">${bin ? (v ? 'Y' : 'N') : fmtN(v)}</text>
      <text x="${cx.toFixed(1)}" y="${base + 13}" text-anchor="middle" font-size="9" fill="var(--muted)">${g.home ? '' : '@'}${esc(String(g.opp).slice(0, 4))}</text>
      <text x="${cx.toFixed(1)}" y="${base + 25}" text-anchor="middle" font-size="8" fill="var(--muted)">${esc(new Date(g.date).toLocaleDateString([], { month: 'numeric', day: 'numeric' }))}</text>
      <text x="${cx.toFixed(1)}" y="${base + 36}" text-anchor="middle" font-size="8" fill="var(--muted)">${Math.round(g.wk)}${esc(tsWk().short)}</text></g>`; }).join('')}
    ${bin ? '' : `<line x1="24" x2="${W - 6}" y1="${y(line).toFixed(1)}" y2="${y(line).toFixed(1)}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="5 4"/><text x="2" y="${(y(line) + 3).toFixed(1)}" font-size="10" fill="var(--amber)">${fmtN(line)}</text>
    <line x1="24" x2="${W - 6}" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}" stroke="var(--sky)" stroke-width="1.2" stroke-dasharray="2 3"/>`}
  </svg></div>`;
}
const tsChip = (key, lab, on, extra = '') => `<button type="button" class="ts-chip ${on ? 'on' : ''}" data-tsf="${esc(key)}">${lab}${extra}</button>`;
function tsRankTag(rk, side) { if (!rk) return ''; const s = rk.r / rk.of, good = side === 'U' ? s <= 0.34 : s > 0.66, bad = side === 'U' ? s > 0.66 : s <= 0.34; return ` <b class="${good ? 'green' : bad ? 'rose' : ''}">#${rk.r}</b>`; }
function renderTesting() {
  const S = tsF(), box = $('tsBody'); if (!box) return;
  if (box.clientWidth) TS.cw = box.clientWidth;   // draw the chart at the real width (phones)
  $('tsSport').querySelectorAll('[data-tssp]').forEach(b => b.classList.toggle('on', b.dataset.tssp === tsSp()));
  if (!TS_MK_().some(m => m[0] === S.mk)) S.mk = TS_MK_()[0][0];
  let X = tsCtx();
  const grp = X.P?.group;
  if (X.P && !tsMkFits(tsMk(S.mk), grp)) { const f0 = TS_MK_().find(m => tsMkFits(m, grp)); if (f0) { S.mk = f0[0]; X = tsCtx(); } }
  $('tsMkts').innerHTML = TS_MK_().filter(m => tsMkFits(m, grp)).map(m => `<button type="button" class="ts-chip ${S.mk === m[0] ? 'on' : ''}" data-tsmk="${m[0]}">${m[1]}</button>`).join('');
  const allN = [...REG.events.values()].filter(e => e.sport === tsSp() && e.state === 'pre').length;
  if (document.activeElement !== $('tsSearch')) $('tsSearch').value = APP.q || '';
  $('tsSearchCount').textContent = gameQ() ? `${(X.evs || []).length}/${allN}` : '';
  $('tsGames').innerHTML = (X.evs || []).map(e => `<button type="button" class="ts-game ${X.ev?.eventId === e.eventId ? 'on' : ''}" data-tsgame="${esc(e.eventId)}"><b>${esc(e.awayAbbr)} <span class="muted">@</span> ${esc(e.homeAbbr)}</b><span>${esc(new Date(e.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</span></button>`).join('') || (gameQ() ? `<span class="xs muted">No ${tsSp()} games match "${esc(APP.q)}"</span>` : `<span class="xs muted">No upcoming ${tsSp()} games loaded</span>`);
  $('tsGames').querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  $('tsPlayer').innerHTML = (X.players || []).map(p => `<option value="${esc(p.playerId)}" ${X.P?.playerId === p.playerId ? 'selected' : ''}>${esc(p.playerName)} · ${esc(String(p.teamId) === String(X.ev.homeTeamId) ? X.ev.homeAbbr : X.ev.awayAbbr)}${p.group ? ' · ' + esc(p.group) : ''}</option>`).join('');
  $('tsStatus').innerHTML = TS.busy || TS.msg ? `<span class="${TS.busy ? 'muted' : 'amber'}">${esc(TS.msg)}</span>` : '';
  if (!X.P) { box.innerHTML = TS.busy ? '' : `<div class="xs muted">Pick a game. If the list is empty, there are no upcoming ${tsSp()} games loaded yet.</div>`; return; }
  const SP = tsSp(), C = AN_SP[SP], WK = tsWk(), k = `${SP}:${X.P.playerId}`, G = tsGames(X.P.playerId);
  if (!REG.logs[k] || !AN.h2h[k]) { box.innerHTML = '<div class="xs muted">Loading his game logs…</div>'; tsLoadPlayer(X.P.playerId); return; }
  const m = X.m, bin = tsBin(S.mk), cur = tsCurSeason();
  for (const g of G) g.v = m[2](g);
  const curG = G.filter(g => g.season === cur);
  X.avgWk = anAvg(curG.slice(0, 10).map(g => g.wk)) ?? anAvg(G.slice(0, 10).map(g => g.wk));
  const pos = C.pos[X.P.group] ? X.P.group : null, posName = pos ? C.pos[pos] : null;
  // ranks / similar players use whatever box scores are loaded so far (they fill in while the season loads)
  const lgState = TS.ready?.[SP] ? 'ready' : TS.err?.[SP] ? 'err' : 'loading', lgHave = anTeams(SP).some(t => anGames(SP, t).length >= 3);
  X.ranks = lgHave ? tsRanks(S.mk, pos) : null;
  const lgNote = lgState === 'ready' ? '' : lgState === 'err' ? `<div class="xs amber" style="margin:.3rem 0">Couldn't load this season's box scores (${esc(TS.err[SP])}). <button type="button" class="xs" data-tsretry>Retry</button></div>`
    : `<div class="xs muted" style="margin:.3rem 0">Loading this season's box scores${TS.prog?.[SP] ? ` (${TS.prog[SP].d}/${TS.prog[SP].t} games)` : ''}… ${lgHave ? 'Numbers below use the games loaded so far and update as more arrive.' : 'Ranks appear once a few games per team are in.'}</div>`;
  // line: the books' line (Load lines), else what you typed, else the season average rounded to .5
  const bookLine = X.book?.line ?? null, seasonAvg = anAvg((curG.length ? curG : G).map(g => g.v));
  const defLine = bookLine ?? (seasonAvg === null ? 0.5 : Math.max(0.5, Math.floor(seasonAvg) + 0.5));
  const lineKey = `${X.P.playerId}|${S.mk}`; if (S.lineKey !== lineKey) { S.lineKey = lineKey; S.line = null; }
  const line = bin ? 0.5 : (S.line ?? defLine), side = bin ? 'O' : S.side;
  const gs = tsFilter(G, X), st = tsStats(gs.map(g => g.v), line, side, bin), f = S.f, seasons = f.seasons?.length ? f.seasons : [cur];
  const allSeasons = [...new Set([cur, ...G.map(g => g.season)])].sort().reverse().slice(0, 3);
  const rk = key => X.ranks?.[key]?.[X.oppId] || null;
  const mid = S.mode === 'med' ? st.med : st.avg;
  const tile = (lab, val, cls = '') => `<div class="inset" style="padding:.5rem;text-align:center"><div class="xs muted">${lab}</div><div class="lg xb mono ${cls}">${val}</div></div>`;
  const hr = st.gn ? st.h / st.gn : null, hrCls = hr === null ? 'muted' : hr >= 0.6 ? 'green' : hr <= 0.4 ? 'rose' : 'amber';
  const sug = `<div class="row" style="flex-wrap:wrap;gap:.35rem">
      ${tsChip('season:cur', `${cur} only`, seasons.length === 1 && seasons[0] === cur)}${tsChip('season:l3', 'L3 Seasons', seasons.length >= Math.min(3, allSeasons.length) && allSeasons.length > 1)}
      ${['5', '10', '20'].map(n => tsChip('sample:' + n, 'L' + n, f.sample === n)).join('')}${tsChip('sample:max', `Max (${G.filter(g => seasons.includes(g.season)).length})`, !f.sample || f.sample === 'max')}
      ${tsChip('minutes', SP === 'NFL' ? `${WK.lab[0].toUpperCase() + WK.lab.slice(1)} ${X.avgWk ? Math.round(0.75 * X.avgWk) + '+' : ''}` : `Minutes ${X.avgWk ? Math.round(X.avgWk - 4) + '+' : ''}`, f.minutes)}${tsChip('h2h', `H2H vs ${esc(X.oppAbbr)}`, f.h2h)}
      ${tsRK().map(([key, lab]) => tsChip('rk_' + key, key === 'dvp' ? `Def vs Position (${esc(m[1])})` : lab, f['rk_' + key], X.ranks ? tsRankTag(rk(key), side) : '')).join('')}
    </div>${lgNote}`;
  const num = (key, lab) => `<label class="xs">${lab} ≥ <input type="number" min="0" step="1" data-tsnum="${key}" value="${f[key] ?? ''}" style="width:4.2rem"></label>`;
  const all = `<div class="stack" style="gap:.25rem">
      <div ${tsAcc('season')}><button type="button" class="ts-acc-h" data-tsacc="season" aria-expanded="${TS.acc.has('season')}"><span>Season &amp; Games</span><span class="ts-acc-i" aria-hidden="true">+</span></button><div class="ts-acc-b"><div class="row" style="flex-wrap:wrap;gap:.35rem">${allSeasons.map(s => tsChip('seasonT:' + s, s, seasons.includes(s))).join('')}<span class="muted xs">·</span>${['5', '10', '20'].map(n => tsChip('sample:' + n, 'Last ' + n, f.sample === n)).join('')}${tsChip('sample:max', 'All', !f.sample || f.sample === 'max')}${tsChip('h2h', 'Only vs ' + esc(X.oppAbbr), f.h2h)}</div></div></div>
      <div ${tsAcc('splits')}><button type="button" class="ts-acc-h" data-tsacc="splits" aria-expanded="${TS.acc.has('splits')}"><span>Splits</span><span class="ts-acc-i" aria-hidden="true">+</span></button><div class="ts-acc-b"><div class="row" style="flex-wrap:wrap;gap:.35rem">${tsChip('home:home', 'Home', f.home === 'home')}${tsChip('home:away', 'Away', f.home === 'away')}<span class="muted xs">·</span>${tsChip('res:W', 'Team won', f.res === 'W')}${tsChip('res:L', 'Team lost', f.res === 'L')}<span class="muted xs">·</span>${SP === 'NFL' ? tsChip('rest:s', 'Short week', f.rest === 's') + tsChip('rest:n', 'Normal week', f.rest === 'n') + tsChip('rest:l', 'After bye / extra rest', f.rest === 'l') : tsChip('rest:0', 'Back-to-back', f.rest === '0') + tsChip('rest:1', '1 day rest', f.rest === '1') + tsChip('rest:2', '2+ days rest', f.rest === '2')}</div></div></div>
      <div ${tsAcc('opp')}><button type="button" class="ts-acc-h" data-tsacc="opp" aria-expanded="${TS.acc.has('opp')}"><span>Opponent Rankings <span class="muted">(games vs teams ranked within ±5 of ${esc(X.oppAbbr)}; ranks are this season's, 1 = allows fewest)</span></span><span class="ts-acc-i" aria-hidden="true">+</span></button><div class="ts-acc-b"><div class="row" style="flex-wrap:wrap;gap:.35rem">${tsRK().map(([key, lab]) => tsChip('rk_' + key, key === 'dvp' ? `Def vs ${posName ? posName + 's' : 'position'} (${esc(m[1])})` : lab, f['rk_' + key], X.ranks ? tsRankTag(rk(key), side) : '')).join('')}${lgNote}</div></div></div>
      <div ${tsAcc('stats')}><button type="button" class="ts-acc-h" data-tsacc="stats" aria-expanded="${TS.acc.has('stats')}"><span>Player Stats</span><span class="ts-acc-i" aria-hidden="true">+</span></button><div class="ts-acc-b"><div class="row" style="flex-wrap:wrap;gap:.6rem;align-items:center">${tsChip('minutes', SP === 'NFL' ? `${esc(WK.lab[0].toUpperCase() + WK.lab.slice(1))} near his average` : 'Minutes near his average', f.minutes)}${tsStatMins().map(([key, , lab]) => num(key, lab)).join('')}</div></div></div>
    </div>`;
  const nActive = Object.entries(f).filter(([k2, v]) => v && !(k2 === 'seasons' && v.length === 1 && v[0] === cur) && !(k2 === 'sample' && v === 'max')).length;
  // splits table (same seasons as the filter)
  const base = G.filter(g => seasons.includes(g.season));
  const splitRow = (lab, xs) => { const s2 = tsStats(xs.map(g => g.v), line, side, bin); return `<tr><td>${lab}</td><td class="mono">${s2.n}</td><td class="mono">${s2.n ? (bin ? pct(s2.avg) : anF(S.mode === 'med' ? s2.med : s2.avg)) : '—'}</td><td>${s2.gn ? (q => `<div class="ts-bar"><div style="width:${Math.round(q * 100)}%;background:var(--${q >= 0.6 ? 'green' : q <= 0.4 ? 'rose' : 'amber'})"></div></div><span class="mono ${q >= 0.6 ? 'green' : q <= 0.4 ? 'rose' : 'amber'}">${Math.round(q * 100)}%</span> <span class="muted mono">${s2.h}/${s2.gn}</span>`)(s2.h / s2.gn) : '<span class="muted">—</span>'}</td></tr>`; };
  const tierOf = g => { const o = X.ranks?.dvp?.[g.oppId]; return o ? (o.r <= 10 ? 'top' : o.r > o.of - 10 ? 'bot' : 'mid') : null; };   // 10 of 30 / 32
  const splits = `<table class="xs ts-tbl"><thead><tr><th>Split</th><th>G</th><th>${S.mode === 'med' ? 'Med' : 'Avg'}</th><th>Hit</th></tr></thead><tbody>
    ${splitRow('All', base)}${splitRow('Last 5', base.slice(0, 5))}${splitRow('Last 10', base.slice(0, 10))}${splitRow('Home', base.filter(g => g.home === true))}${splitRow('Away', base.filter(g => g.home === false))}
    ${splitRow('Team won', base.filter(g => g.res === 'W'))}${splitRow('Team lost', base.filter(g => g.res === 'L'))}${SP === 'NFL' ? splitRow('Short week', base.filter(g => g.rest !== null && g.rest <= 4)) + splitRow('After bye / extra rest', base.filter(g => g.rest >= 8)) : splitRow('Back-to-back', base.filter(g => g.rest === 0)) + splitRow('2+ days rest', base.filter(g => g.rest >= 2))}
    ${X.ranks ? splitRow('vs top-10 D (this stat/pos)', base.filter(g => tierOf(g) === 'top')) + splitRow('vs bottom-10 D', base.filter(g => tierOf(g) === 'bot')) : ''}${splitRow('vs ' + esc(X.oppAbbr), base.filter(g => g.oppId === X.oppId))}${splitRow('vs ' + esc(X.oppAbbr) + ' (last 3 seasons)', G.filter(g => g.oppId === X.oppId))}</tbody></table>`;
  // similar players vs tonight's opponent (from the Analyze engine)
  let sim = lgState === 'err' ? lgNote : `<div class="xs muted">Loading this season's box scores${TS.prog?.[SP] ? ` (${TS.prog[SP].d}/${TS.prog[SP].t} games)` : ''}…</div>`, matchup = '';
  if (lgHave) {
    const A = m[3] ? anCompute({ sport: SP, player: X.P.playerName, pid: X.P.playerId, mm: m[3], side, line, start: X.ev.start }) : null;
    // comparable = same position with a similar workload, against tonight's opponent this season (every market, from box scores)
    const qualV = X.avgWk ? Math.max(WK.floor, Math.round(WK.k * X.avgWk)) : WK.floor;
    const avgMap = tsAvgMap(SP, S.mk), me = curG.length ? anAvg(curG.map(g => g.v)) : seasonAvg;
    const band = !bin && me > 0 ? [me * 0.65, me * 1.35] : null;
    const simAll = pos ? anGames(SP, X.oppId).flatMap(gm => gm.against.filter(l => l.pos === pos && (WK.f(l) || 0) >= qualV && (!band || !avgMap[l.id] || (avgMap[l.id].avg >= band[0] && avgMap[l.id].avg <= band[1])))
      .map(l => ({ ...l, date: gm.date, teamAbbr: gm.opp, vol: WK.f(l), v: m[2](l), sAvg: avgMap[l.id]?.avg ?? null })).filter(l => Number.isFinite(l.v))) : [];
    if (!pos) sim = '<div class="xs muted">His position is unknown, so there are no comparable players.</div>';
    else {
      const rows = simAll.map(l => ({ ...l, diff: bin ? null : l.v - line, ok: bin ? l.v >= 1 : l.v === line ? null : side === 'U' ? l.v < line : l.v > line }));
      const graded = rows.filter(r => r.ok !== null), per = 10, pages = Math.max(1, Math.ceil(rows.length / per)); TS.page = Math.min(TS.page, pages - 1);
      const ad = bin ? null : anAvg(rows.map(r => r.diff));
      sim = `<div class="grid" style="grid-template-columns:repeat(3,1fr);gap:.5rem;margin-bottom:.5rem">${tile('AVG DIFF', ad === null ? '—' : (ad > 0 ? '+' : '') + anF(ad), ad === null ? 'muted' : (side === 'U' ? ad < 0 : ad > 0) ? 'green' : 'rose')}${tile('AVG DIFF %', ad === null || !line ? '—' : (ad > 0 ? '+' : '') + anF(ad / line * 100, 0) + '%', ad === null ? 'muted' : (side === 'U' ? ad < 0 : ad > 0) ? 'green' : 'rose')}${tile('HIT RATE', graded.length ? `${Math.round(graded.filter(r => r.ok).length / graded.length * 100)}%` : '—', graded.length ? (graded.filter(r => r.ok).length / graded.length >= 0.6 ? 'green' : graded.filter(r => r.ok).length / graded.length <= 0.4 ? 'rose' : 'amber') : 'muted')}</div>
        ${lgState === 'ready' ? '' : '<div class="xs amber" style="margin-bottom:.3rem">Partial: more box scores still loading.</div>'}<div class="xs muted" style="margin-bottom:.3rem">${esc(posName[0].toUpperCase() + posName.slice(1))}s with ${qualV}+ ${esc(WK.lab)}${band ? ` who average ${anF(band[0])}–${anF(band[1])} ${esc(m[1].toLowerCase())} (his ${anF(me)})` : ''} against ${esc(X.oppAbbr)} this season (${rows.length} player-games)</div>
        ${rows.length ? `<div class="table-wrap"><table class="xs ts-tbl"><thead><tr><th>Date</th><th>Team</th><th>Player</th><th>Avg</th><th>Line</th><th>Result</th><th>Diff %</th></tr></thead><tbody>${rows.slice(TS.page * per, TS.page * per + per).map(r => `<tr><td class="mono">${esc(new Date(r.date).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</td><td>${esc(r.teamAbbr)}</td><td>${esc(r.name)}</td><td class="mono muted">${r.sAvg === null ? '—' : bin ? pct(r.sAvg, 0) : anF(r.sAvg)}</td><td class="mono">${bin ? 'Yes' : fmtN(line)}</td><td><span class="ts-res ${r.ok === null ? '' : r.ok ? 'hit' : 'miss'}">${bin ? (r.v ? 'Yes' : 'No') : fmtN(r.v)}</span></td><td class="mono ${r.ok === null ? 'muted' : r.ok ? 'green' : 'rose'}">${bin || !line ? '—' : (r.diff > 0 ? '+' : '') + Math.round(r.diff / line * 100) + '%'}</td></tr>`).join('')}</tbody></table></div>
          <div class="row" style="justify-content:center;gap:.5rem;margin-top:.35rem"><button type="button" class="xs" data-tspage="-1" ${TS.page ? '' : 'disabled'}>‹</button><span class="xs muted">${TS.page + 1} / ${pages}</span><button type="button" class="xs" data-tspage="1" ${TS.page < pages - 1 ? '' : 'disabled'}>›</button></div>` : '<div class="xs muted">Insufficient data</div>'}`;
      if (A && !A.err) matchup = `<div ${tsAcc('matchup')}><button type="button" class="ts-acc-h" data-tsacc="matchup" aria-expanded="${TS.acc.has('matchup')}"><span>🔍 Full matchup analysis vs ${esc(X.oppAbbr)} (defense, position, score)</span><span class="ts-acc-i" aria-hidden="true">+</span></button><div class="ts-acc-b">${anHtml(A).replace(/<button type="button" class="xs" data-olanclose>Close ✕<\/button>/, '')}</div></div>`;
    }
  }
  // quick hit-rate strip (same seasons, before the other filters)
  const strip = [['L5', base.slice(0, 5)], ['L10', base.slice(0, 10)], ['L20', base.slice(0, 20)], [seasons.length > 1 ? 'All' : 'Season', base], ['H2H 3 yrs', G.filter(g => g.oppId === X.oppId)]].map(([lab, xs]) => {
    const q = tsStats(xs.map(g => g.v), line, side, bin), r2 = q.gn ? q.h / q.gn : null;
    return `<div class="ts-cell"><span>${lab}</span><b class="${r2 === null ? 'muted' : r2 >= 0.6 ? 'green' : r2 <= 0.4 ? 'rose' : 'amber'}">${r2 === null ? '—' : Math.round(r2 * 100) + '%'}</b><i>${q.gn ? q.h + '/' + q.gn : 'no games'}</i></div>`; }).join('');
  const ring = (() => { const r = 34, c = 2 * Math.PI * r, f = hr ?? 0, col = hr === null ? 'var(--muted)' : `var(--${hrCls === 'muted' ? 'muted' : hrCls})`;
    return `<svg viewBox="0 0 84 84" width="92" height="92" role="img" aria-label="Hit rate"><circle cx="42" cy="42" r="${r}" fill="none" stroke="#1f2937" stroke-width="9"/><circle cx="42" cy="42" r="${r}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 42 42)"/>
      <text x="42" y="44" text-anchor="middle" font-size="19" font-weight="800" fill="currentColor">${hr === null ? '—' : Math.round(hr * 100) + '%'}</text><text x="42" y="58" text-anchor="middle" font-size="8.5" fill="var(--muted)">${st.h}/${st.gn} hit</text></svg>`; })();
  const stat = (lab, val, cls = '') => `<div class="ts-stat"><span>${lab}</span><b class="mono ${cls}">${val}</b></div>`;
  const dcls = v => v === null ? 'muted' : (side === 'U' ? v < 0 : v > 0) ? 'green' : 'rose';
  const pill = (lab, val, cls = '') => `<span class="ts-pill"><span>${lab}</span><b class="mono ${cls}">${val}</b></span>`;
  const ini = X.P.playerName.split(/\s+/).map(w => w[0]).slice(0, 2).join('');
  box.innerHTML = `<div class="stack" style="gap:.75rem">
    <div class="ts-hero">
      <div class="ts-head"><span>${esc(ini)}</span><img src="https://a.espncdn.com/i/headshots/${SP === 'NFL' ? 'nfl' : 'nba'}/players/full/${esc(X.P.playerId)}.png" alt="" loading="lazy" onerror="this.remove()"></div>
      <div class="ts-who">
        <div class="ts-name">${esc(X.P.playerName)}</div>
        <div class="xs muted">${esc(X.teamAbbr)}${posName ? ' · ' + posName[0].toUpperCase() + posName.slice(1) : ''} · ${X.home ? 'vs' : '@'} ${esc(X.oppAbbr)} · ${esc(new Date(X.ev.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }))}</div>
        <div class="row" style="flex-wrap:wrap;gap:.3rem;margin-top:.35rem">${pill(esc(m[1]), bin ? 'Yes' : '')}${bookLine !== null ? pill('Book line', fmtN(bookLine)) : '<span class="ts-pill muted">No book line · press Load lines</span>'}${X.row?.mean > 0 && !bin ? pill('Model', anF(X.row.mean), 'sky') : ''}${seasonAvg !== null ? pill('Season ' + (bin ? 'rate' : 'avg'), bin ? pct(seasonAvg) : anF(seasonAvg)) : ''}</div>
      </div>
      ${bin ? '' : `<div class="ts-ctl"><span class="seg ts-seg"><button type="button" class="${side === 'O' ? 'on' : ''}" data-tsside="O">Over</button><button type="button" class="${side === 'U' ? 'on' : ''}" data-tsside="U">Under</button></span>
        <div class="ts-step"><button type="button" data-tsstep="-1" aria-label="Lower line">−</button><input id="tsLine" type="number" step="0.5" value="${line}" aria-label="Line"><button type="button" data-tsstep="1" aria-label="Raise line">+</button></div>
        ${S.line !== null && bookLine !== null ? '<button type="button" class="xs ts-link" data-tsreset>↺ Book line</button>' : ''}</div>`}
    </div>
    <div class="ts-sum">
      <div class="ts-ring">${ring}<div class="xs muted" style="text-align:center">${bin ? esc(m[1]) : `${side === 'U' ? 'Under' : 'Over'} ${fmtN(line)}`}<br>${st.n} game${st.n === 1 ? '' : 's'}${nActive ? ` · <span class="amber">${nActive} filter${nActive === 1 ? '' : 's'}</span>` : ''}</div></div>
      <div class="ts-stats">${stat(bin ? 'Rate' : S.mode === 'med' ? 'Median' : 'Average', mid === null ? '—' : bin ? pct(mid) : anF(mid))}${bin ? stat('Hits', `${st.h}/${st.gn}`) : stat('Avg diff', st.diff === null ? '—' : (st.diff > 0 ? '+' : '') + anF(st.diff), dcls(st.diff)) + stat('Avg diff %', st.diffP === null ? '—' : (st.diffP > 0 ? '+' : '') + anF(st.diffP * 100, 0) + '%', dcls(st.diffP))}${stat('Avg ' + WK.lab, anF(anAvg(gs.map(g => g.wk))))}</div>
    </div>
    <div class="ts-strip">${strip}</div>
    <div class="ts-panel"><div class="row between" style="flex-wrap:wrap;gap:.4rem;margin-bottom:.4rem"><div class="ts-h">Game log <span class="muted">· ${st.n} game${st.n === 1 ? '' : 's'}</span></div><div class="ts-legend"><i style="background:var(--green)"></i>hit <i style="background:var(--rose)"></i>miss ${bin ? '' : '<i class="dash" style="border-color:var(--amber)"></i>line <i class="dash dot" style="border-color:var(--sky)"></i>avg'}</div></div>${tsChart(gs, line, side, bin)}</div>
    <div class="ts-panel stack" style="gap:.6rem">
      <div class="row between" style="gap:.4rem;flex-wrap:wrap"><span class="seg ts-seg"><button type="button" class="${S.ft === 'sug' ? 'on' : ''}" data-tsft="sug">Suggested</button><button type="button" class="${S.ft === 'all' ? 'on' : ''}" data-tsft="all">All Filters</button></span>
        <div class="row" style="gap:.4rem;align-items:center"><span class="xs muted">Mode</span><span class="seg ts-seg sm2"><button type="button" class="${S.mode !== 'med' ? 'on' : ''}" data-tsmode="avg">Avg</button><button type="button" class="${S.mode === 'med' ? 'on' : ''}" data-tsmode="med">Med</button></span>${nActive ? '<button type="button" class="xs" data-tsclear>Clear filters</button>' : ''}</div></div>
      ${S.ft === 'all' ? all : sug}
    </div>
    <div class="an-grid">
      <div class="ts-panel"><div class="ts-h" style="margin-bottom:.4rem">Splits ${bin ? '' : `vs ${side === 'U' ? 'Under' : 'Over'} ${fmtN(line)}`} <span class="muted">(${seasons.join(', ')})</span></div>${splits}</div>
      <div class="ts-panel"><div class="ts-h" style="margin-bottom:.4rem">Similar players vs ${esc(X.oppAbbr)}</div>${sim}</div>
    </div>
    ${matchup}
  </div>`;
  TS.cw = box.clientWidth || TS.cw;
}
async function tsLoadPlayer(pid) {
  if (TS.loadingPid === pid) return; TS.loadingPid = pid;
  try { await anEnsureLogs(tsSp(), pid); } catch {}
  TS.loadingPid = null; if (APP.view === 'testing') renderTesting();
}
async function openTesting() {
  if (TS.busy) return renderTesting();
  const sp = tsSp();
  TS.busy = true; TS.msg = `Loading ${sp} games and rosters…`; renderTesting();
  try {
    if (APP.sport !== sp) { APP.sport = sp; APP.eventId = null; APP.simCache.clear(); renderChrome(); await syncSport(false, true); }
    await preloadSlate(); refreshAllSims(); renderTesting();
    TS.ready ||= {}; TS.err ||= {}; TS.prog ||= {};
    if (!TS.ready[sp]) { delete TS.err[sp];
      const tick = setInterval(() => { TS.msg = AN.msg || 'Loading this season\'s box scores…'; $('tsStatus').innerHTML = `<span class="muted">${esc(TS.msg)}</span>`; }, 700);
      try { await anEnsureLeague(sp, (d, t) => { TS.prog[sp] = { d, t }; if (APP.view === 'testing') renderTesting(); }); TS.ready[sp] = true; delete TS.prog[sp]; }
      catch (e) { TS.err[sp] = e.message || 'network error'; }
      finally { clearInterval(tick); } }
    TS.msg = '';
  } catch (e) { TS.msg = e.message || 'Load failed'; }
  TS.busy = false; renderTesting();
}
function tsWire() {
  const S = tsF(), rer = () => { save(); renderTesting(); };
  $('tsSport').addEventListener('click', e => { const b = e.target.closest('[data-tssp]'); if (!b || b.dataset.tssp === tsSp()) return;
    S.sp = b.dataset.tssp; S.game = ''; S.pid = ''; S.f = {}; S.line = null; S.mk = TS_MK_()[0][0]; TS.page = 0; save(); openTesting(); });
  $('tsMkts').addEventListener('click', e => { const b = e.target.closest('[data-tsmk]'); if (!b) return; S.mk = b.dataset.tsmk; TS.page = 0; rer(); });
  let tsQT = null;
  $('tsSearch').addEventListener('input', e => { APP.q = e.target.value; $('gameSearch').value = APP.q; clearTimeout(tsQT); tsQT = setTimeout(() => { S.game = ''; S.pid = ''; TS.page = 0; renderTesting(); renderTicker(); }, 150); });
  $('tsSearch').addEventListener('keydown', e => { if (e.key === 'Escape') { e.target.value = APP.q = ''; $('gameSearch').value = ''; renderTesting(); renderTicker(); } });
  $('tsGames').addEventListener('click', e => { const b = e.target.closest('[data-tsgame]'); if (!b) return; S.game = b.dataset.tsgame; S.pid = ''; TS.page = 0; rer(); });
  $('tsPlayer').addEventListener('change', e => { S.pid = e.target.value; TS.page = 0; rer(); });
  $('tsLoadBtn').addEventListener('click', async () => { if (!hasOdds()) { TS.msg = 'Add your Odds API key (Prop outliers) first.'; renderTesting(); return; } TS.msg = 'Loading sportsbook lines…'; TS.busy = true; renderTesting(); try { await autoFillLines(tsSp(), false); refreshAllSims(); TS.msg = ''; } catch (e) { TS.msg = e.message; } TS.busy = false; renderTesting(); });
  $('tsBody').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return; const d = t.dataset, f = S.f;
    if (d.tsacc) { const box = t.closest('.ts-acc'), on = !TS.acc.has(d.tsacc); on ? TS.acc.add(d.tsacc) : TS.acc.delete(d.tsacc); box.classList.toggle('open', on); t.setAttribute('aria-expanded', on); return; }
    if (d.tsside) { S.side = d.tsside; rer(); return; }
    if (d.tsstep) { const L = +($('tsLine').value || 0.5) + 0.5 * (+d.tsstep); S.line = Math.max(0, L); rer(); return; }
    if ('tsreset' in d) { S.line = null; rer(); return; }
    if (d.tsft) { S.ft = d.tsft; rer(); return; }
    if (d.tsmode) { S.mode = d.tsmode; rer(); return; }
    if ('tsclear' in d) { S.f = {}; rer(); return; }
    if ('tsretry' in d) { if (TS.err) delete TS.err[tsSp()]; openTesting(); return; }
    if (d.tspage) { TS.page += +d.tspage; renderTesting(); return; }
    if (!d.tsf) return;
    const [key, val] = d.tsf.split(':'), cur = tsCurSeason();
    if (key === 'season') f.seasons = val === 'cur' ? [cur] : [...new Set(tsGames(tsCtx().P?.playerId || '').map(g => g.season).concat(cur))].sort().reverse().slice(0, 3);
    else if (key === 'seasonT') { const s = new Set(f.seasons?.length ? f.seasons : [cur]); s.has(val) ? s.delete(val) : s.add(val); f.seasons = s.size ? [...s] : [cur]; }
    else if (['sample', 'home', 'res', 'rest'].includes(key)) f[key] = f[key] === val ? null : val;
    else f[key] = !f[key];
    TS.page = 0; rer();
  });
  $('tsBody').addEventListener('change', e => {
    // re-render after the event finishes (a blur-triggered change must not replace the node mid-event)
    if (e.target.id === 'tsLine') { const v = num(e.target.value); S.line = v === null ? null : v; setTimeout(rer, 0); }
    const k = e.target.dataset?.tsnum; if (k) { const v = num(e.target.value); S.f[k] = v > 0 ? v : null; setTimeout(rer, 0); }
  });
}

/* =====================================================================
   SIM BREAKDOWN — what the model's simulation of one game actually says.
   Everything here comes from simulate() with the betting lines blanked out, and it never calls The Odds API
   (no autoFill, no olOddsGet): only REG data already in memory, ESPN results and the local prediction log.
   Team A = home (teal, right of zero) · Team B = away (coral, left of zero).
   ===================================================================== */
var SB = { eid: null, q: '', sim: null, key: '', pick: 0, anim: 0, hAnim: 0, logAll: false, logN: 25, busyForm: {} };
const SB_TEAL = '#2dd4bf', SB_CORAL = '#fb7c6b';
const SB_PERIODS = sp => isSoc(sp) ? { n: 2, lab: 'H', len: 45, clock: 'up' } : sp === 'NHL' ? { n: 3, lab: 'P', len: 20 } : sp === 'CBB' ? { n: 2, lab: 'H', len: 20 } : sp === 'NBA' ? { n: 4, lab: 'Q', len: 12 } : { n: 4, lab: 'Q', len: 15 };
const sbEvents = () => eventsForSport();
function sbEvent() { const evs = sbEvents(); return evs.find(e => e.eventId === SB.eid) || evs.find(e => e.eventId === APP.eventId) || evs.find(e => e.state === 'pre') || evs[0] || null; }
// the model's own run: same ratings / injuries / home edge as the Simulator, with every line removed so nothing market-based can leak in
function sbSim(ev) {
  const P = paramsFor(ev);
  P.lines = { ...P.lines, spread: null, total: null, awayMl: null, homeMl: null, fairHome: null, fairOver: null, overOdds: null, underOdds: null };
  const key = `${ev.sport}:${ev.eventId}:${P.simCount}:${JSON.stringify(P.ratings)}:${P.hfa}:${P.autoInj}`;
  if (SB.sim && SB.key === key) return SB.sim;
  const s = simulate(ev, P), n = s.n, mar = new Int16Array(n);
  for (let i = 0; i < n; i++) mar[i] = s.simH[i] - s.simA[i];
  const sorted = Int16Array.from(mar).sort();
  s.medMargin = sorted[Math.floor(n / 2)]; s.mar = mar; s.marSorted = sorted;
  SB.sim = s; SB.key = key; SB.pick = 0;
  return s;
}

function openBreakdown() {
  renderBreakdown();
  // fill the last-10 form from ESPN results if it isn't cached yet (free ESPN calls, never odds credits)
  const ev = sbEvent();
  if (ev && !SB.busyForm[ev.sport] && (!teamGames(ev.sport, ev.awayTeamId).length || !teamGames(ev.sport, ev.homeTeamId).length)) {
    SB.busyForm[ev.sport] = true;
    seasonResultEvents(ev.sport).then(() => { TEAM_GAMES.memo.clear(); if (APP.view === 'breakdown') renderBreakdown(true); }).catch(() => {});
  }
  if (typeof gradeAll === 'function') gradeAll(false).then(() => { if (APP.view === 'breakdown') sbPaintLog(); }).catch(() => {});
}

function renderBreakdown(keepAnim) {
  const all = sbEvents(), q = normQ(SB.q || '').trim(), evs = all.filter(e => !q || gameMatches(e, q));
  const ev = sbEvent();
  $('sbGames').innerHTML = !all.length ? `<div class="xs muted">No ${APP.sport} games on the slate right now.</div>`
    : !evs.length ? `<div class="xs muted">No games match "${esc(SB.q)}".</div>`
    : evs.map(e => {
      const when = e.state === 'pre' ? new Date(e.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : esc(e.statusText || (e.state === 'post' ? 'Final' : 'Live'));
      return `<button type="button" class="sb-g ${ev && e.eventId === ev.eventId ? 'on' : ''}" data-sbev="${esc(e.eventId)}"><b>${esc(e.awayAbbr)} @ ${esc(e.homeAbbr)}</b><span>${when}</span></button>`;
    }).join('');
  { const tb = $('sbTipsBtn'), tipSport = APP.sport === 'NBA' || APP.sport === 'NFL'; if (tb) { tb.classList.toggle('hidden', !tipSport); tb.textContent = APP.sport === 'NFL' ? '🏈 First TD' : '🏀 Jump tips'; } const tp = $('sbTips'); if (tp) { if (!tipSport) { tp.classList.add('hidden'); SB.tipsOpen = false; tb?.classList.remove('on'); } else if (SB.tipsOpen) tp.innerHTML = sbTipsHtml(); } }
  if (!ev) { $('sbBody').innerHTML = ''; return; }
  if (keepAnim && SB.eid === ev.eventId && SB.sim && $('sbRatings')) { $('sbRatings').innerHTML = sbRatingsHtml(ev, SB.sim); return; }   // late data: refresh the ratings only, don't restart the animations
  SB.eid = ev.eventId;
  let s;
  try { s = sbSim(ev); } catch (e) { $('sbBody').innerHTML = `<div class="card xs rose">Couldn't simulate this game: ${esc(e.message)}</div>`; return; }
  const A = ev.homeAbbr, B = ev.awayAbbr, cfg = SPORTS[ev.sport];
  $('sbBody').innerHTML = `
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">1</span><h3>Matchup ratings</h3><span class="xs muted">the inputs the model uses · <span style="color:${SB_CORAL}">■ ${esc(B)}</span> <span style="color:${SB_TEAL}">■ ${esc(A)}</span></span></div><div id="sbRatings">${sbRatingsHtml(ev, s)}</div></div>
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">2</span><h3>One sample sim</h3><button type="button" class="btn-soft xs" id="sbAgain">🎲 Simulate another</button><button type="button" class="btn-soft xs" id="sbClip" title="Make a 9:16 video of this game for TikTok / Reels">🎬 Export clip</button></div>
      <div id="sbBroad"></div><p class="sb-cap">One game proves nothing.</p></div>
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">3</span><h3>Every sim, by final margin</h3><button type="button" class="btn-soft xs" id="sbReplay">↻ Replay</button></div><div id="sbHist"></div></div>
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">4</span><h3>Results</h3></div><div id="sbCards">${sbCardsHtml(ev, s)}</div></div>
    ${ev.sport === 'NFL' || ev.sport === 'CFB' ? `<div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">🏈</span><h3>First TD scorer in all ${s.n.toLocaleString()} sims</h3></div><div id="sbFtdAll">${sbFtdAllHtml(ev, s)}</div></div>` : ''}
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">+</span><h3>Overs &amp; unders</h3><span class="xs muted">model % from the sims · Vegas for comparison</span></div><div id="sbOU">${sbOUHtml(ev, s)}</div></div>
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">🧩</span><h3>Same-game parlay</h3><span class="xs muted">how often your legs hit together in the ${s.n.toLocaleString()} sims</span></div><div id="sgpBox">${sgpHtml(ev, s)}</div></div>
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">5</span><h3>Not a sure thing</h3></div><div id="sbDots">${sbDotsHtml(ev, s)}</div></div>
    <div class="card stack sb-sec"><div class="sb-h"><span class="sb-n">6</span><h3>Model vs. reality</h3><label class="xs muted"><input type="checkbox" id="sbLogAll" ${SB.logAll ? 'checked' : ''}> all sports</label></div><div id="sbLog"></div></div>`;
  sbBroadcast(ev, s);
  sbHist(ev, s);
  sbPaintLog();
}

/* ---------- 1. matchup ratings (butterfly bars) ---------- */
function sbRatingsHtml(ev, s) {
  const ra = s.P.ratings.away, rh = s.P.ratings.home, sp = ev.sport, lab = RATING_LABELS[sp] || RATING_LABELS.NBA;
  const avg = (x, y) => Math.round(((x ?? 50) + (y ?? 50)) / 2);
  const formOf = tid => { const g = teamGames(sp, tid).slice(0, 10); if (!g.length) return null; const w = g.filter(x => x.pf > x.pa).length, l = g.filter(x => x.pf < x.pa).length; return { w, l, d: g.length - w - l, n: g.length, m: g.reduce((a, x) => a + x.pf - x.pa, 0) / g.length }; };
  const fa = formOf(ev.awayTeamId), fh = formOf(ev.homeTeamId);
  const span = cfgSpan(sp), dp = sp === 'NHL' || isSoc(sp) ? 2 : 1;
  const ia = s.pr.injA || (s.P.autoInj ? null : { off: 0, def: 0, list: [] }), ih = s.pr.injH || (s.P.autoInj ? null : { off: 0, def: 0, list: [] });
  const cap = { NFL: 8, CFB: 8, NBA: 12, CBB: 10, NHL: 0.6 }[sp] ?? 1;
  const row = (name, sub, va, vh, fa_, fh_, ta, th) => `<div class="sb-r"><div class="sb-v l"><span class="mono">${ta}</span><i style="width:${(clamp(fa_, 0, 1) * 100).toFixed(1)}%;background:${SB_CORAL}"></i></div>
    <div class="sb-lab"><b>${name}</b>${sub ? `<span>${sub}</span>` : ''}</div>
    <div class="sb-v r"><i style="width:${(clamp(fh_, 0, 1) * 100).toFixed(1)}%;background:${SB_TEAL}"></i><span class="mono">${th}</span></div></div>`;
  const rows = [
    row('Offense', `${lab.o1} / ${lab.o2}`, 0, 0, avg(ra.o1, ra.o2) / 100, avg(rh.o1, rh.o2) / 100, avg(ra.o1, ra.o2), avg(rh.o1, rh.o2)),
    row('Defense', `${lab.d1} / ${lab.d2}`, 0, 0, avg(ra.d1, ra.d2) / 100, avg(rh.d1, rh.d2) / 100, avg(ra.d1, ra.d2), avg(rh.d1, rh.d2)),
    row('Pace', '50 = league average', 0, 0, (ra.pace ?? 50) / 100, (rh.pace ?? 50) / 100, ra.pace ?? 50, rh.pace ?? 50),
    row('Recent form', 'last 10 games · avg margin', 0, 0, fa ? 0.5 + fa.m / span : 0, fh ? 0.5 + fh.m / span : 0,
      fa ? `${fa.w}-${fa.l}${fa.d ? '-' + fa.d : ''} · ${fa.m >= 0 ? '+' : ''}${fa.m.toFixed(dp)}` : '—', fh ? `${fh.w}-${fh.l}${fh.d ? '-' + fh.d : ''} · ${fh.m >= 0 ? '+' : ''}${fh.m.toFixed(dp)}` : '—'),
    SPORTS[sp].props ? row('Injuries', 'points lost to who\'s out (shorter = healthier)', 0, 0, ia ? ia.off / cap : 0, ih ? ih.off / cap : 0, ia ? `−${ia.off.toFixed(dp)}` : 'off', ih ? `−${ih.off.toFixed(dp)}` : 'off') : ''
  ].join('');
  const injLine = (inj, ab) => inj && inj.list.length ? `<div class="xs muted"><b>${esc(ab)}:</b> ${inj.list.slice(0, 5).map(x => `${esc(x.name)} <span class="${x.status === 'questionable' ? 'amber' : 'rose'}">${x.status === 'questionable' ? 'Q' : 'Out'}</span>`).join(', ')}${inj.list.length > 5 ? ` +${inj.list.length - 5}` : ''}</div>` : '';
  const net = s.pr.edgesHome.net - s.pr.edgesAway.net;
  return `<div class="sb-teams"><b style="color:${SB_CORAL}">${esc(ev.awayName || ev.awayAbbr)}</b><b style="color:${SB_TEAL}">${esc(ev.homeName || ev.homeAbbr)}</b></div>${rows}
    ${injLine(ia, ev.awayAbbr)}${injLine(ih, ev.homeAbbr)}
    <div class="xs muted">Matchup edge after offense vs. defense: <b class="${net >= 0 ? '' : ''}" style="color:${net >= 0 ? SB_TEAL : SB_CORAL}">${net >= 0 ? ev.homeAbbr : ev.awayAbbr} +${Math.abs(net).toFixed(1)}</b> rating pts · home edge ${ev.neutral ? 'none (neutral site)' : `${signed(s.P.hfa)} pts`} · projected ${esc(ev.awayAbbr)} ${s.pr.muAway.toFixed(1)} – ${esc(ev.homeAbbr)} ${s.pr.muHome.toFixed(1)}</div>
    ${!fa && !fh ? '<div class="xs muted">Last-10 form is loading from ESPN…</div>' : ''}`;
}
const cfgSpan = sp => sp === 'NHL' || isSoc(sp) ? 5 : sp === 'NBA' || sp === 'CBB' ? 30 : 34;

/* ---------- 2. one sample sim, broadcast style ---------- */
function sbSplitUnits(sp, pts, rng) {
  // break a final score into scoring plays a viewer would recognise
  const u = [];
  if (sp === 'NFL' || sp === 'CFB') {
    // touchdowns + field goals first; a missed PAT (6), safety (2) or two-point try (8) only when the score needs one
    outer: for (const tries of [[[]], [[6], [8], [2], [6, 2], [2, 2], [6, 6]]]) for (let k7 = Math.floor(pts / 7); k7 >= 0; k7--) {
      const rem = pts - 7 * k7;
      const t = tries.find(x => { const s = x.reduce((a, b) => a + b, 0); return rem - s >= 0 && (rem - s) % 3 === 0; });
      if (t) { for (let i = 0; i < k7; i++) u.push(7); u.push(...t); for (let i = 0; i < (rem - t.reduce((a, b) => a + b, 0)) / 3; i++) u.push(3); break outer; }
    }
    if (u.reduce((a, b) => a + b, 0) !== pts) { u.length = 0; for (let i = 0; i < pts; i++) u.push(1); }
  } else if (sp === 'NBA' || sp === 'CBB') {
    let r = pts; const ft = Math.round(pts * 0.17); for (let i = 0; i < ft && r > 0; i++) { u.push(1); r--; }
    const threes = Math.floor(r * 0.38 / 3); for (let i = 0; i < threes; i++) { u.push(3); r -= 3; }
    while (r >= 2) { u.push(2); r -= 2; } if (r) u.push(1);
  } else for (let i = 0; i < pts; i++) u.push(1);
  for (let i = u.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [u[i], u[j]] = [u[j], u[i]]; }
  return u;
}
function sbGameScript(ev, a, h, seed) {
  const rng = mulberry32(seed), per = SB_PERIODS(ev.sport), plays = [];
  for (const [side, pts] of [['a', a], ['h', h]]) {
    // spread the scoring plays across periods so each one lands near its share (± a little noise), like a real box score
    const tgt = Array.from({ length: per.n }, () => pts / per.n * (0.85 + rng() * 0.3)), got = Array(per.n).fill(0);
    for (const v of sbSplitUnits(ev.sport, pts, rng)) {
      let k = 0; for (let j = 1; j < per.n; j++) if (tgt[j] - got[j] > tgt[k] - got[k]) k = j;
      got[k] += v; plays.push({ side, v, t: k + 0.02 + rng() * 0.96 });
    }
  }
  plays.sort((x, y) => x.t - y.t);
  const line = { a: Array(per.n).fill(0), h: Array(per.n).fill(0) };
  for (const p of plays) line[p.side][Math.min(per.n - 1, Math.floor(p.t))] += p.v;
  return { plays, line, per };
}
function sbCourtSvg(sp, ev) {
  const W = 940, H = 500;
  if (sp === 'NBA' || sp === 'CBB') {
    const key = (x, dir) => `<rect x="${dir > 0 ? x : x - 190}" y="170" width="190" height="160" fill="rgba(45,212,191,.16)" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>
      <circle cx="${x + dir * 190}" cy="250" r="60" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>
      <path d="M${x} 30 L${x + dir * 140} 30 A237 237 0 0 ${dir > 0 ? 1 : 0} ${x + dir * 140} 470 L${x} 470" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>
      <circle cx="${x + dir * 52}" cy="250" r="9" fill="none" stroke="#f97316" stroke-width="4"/><line x1="${x + dir * 40}" y1="220" x2="${x + dir * 40}" y2="280" stroke="#fff" stroke-width="5"/>`;
    return `<defs><linearGradient id="sbWood" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e3b27a"/><stop offset="1" stop-color="#cf9658"/></linearGradient>
      <pattern id="sbPlank" width="940" height="14" patternUnits="userSpaceOnUse"><rect width="940" height="14" fill="url(#sbWood)"/><line x1="0" y1="13.5" x2="940" y2="13.5" stroke="#a8743d" stroke-opacity=".25"/></pattern></defs>
      <rect width="${W}" height="${H}" fill="url(#sbPlank)"/><rect x="2" y="2" width="${W - 4}" height="${H - 4}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="4"/>
      <line x1="470" y1="0" x2="470" y2="500" stroke="#fff" stroke-opacity=".85" stroke-width="3"/><circle cx="470" cy="250" r="60" fill="rgba(251,124,107,.18)" stroke="#fff" stroke-opacity=".85" stroke-width="3"/>
      ${key(0, 1)}${key(940, -1)}
      <text x="470" y="262" text-anchor="middle" font-size="30" font-weight="900" fill="#fff" fill-opacity=".55" font-family="sans-serif" letter-spacing="2">MC</text>
      ${ev ? `<text transform="translate(330 250) rotate(-90)" text-anchor="middle" font-size="34" font-weight="900" fill="#0f172a" fill-opacity=".12" font-family="sans-serif" letter-spacing="8">${esc(ev.homeAbbr)}</text>
      <text transform="translate(610 250) rotate(90)" text-anchor="middle" font-size="34" font-weight="900" fill="#0f172a" fill-opacity=".12" font-family="sans-serif" letter-spacing="8">${esc(ev.homeAbbr)}</text>` : ''}
      <rect x="250" y="-14" width="440" height="12" rx="3" fill="#1f2937"/>`;
  }
  if (sp === 'NFL' || sp === 'CFB') {
    let yl = ''; for (let i = 1; i < 20; i++) { const x = 80 + i * 39; yl += `<line x1="${x}" y1="10" x2="${x}" y2="490" stroke="#fff" stroke-opacity="${i % 2 ? .35 : .7}" stroke-width="${i % 2 ? 2 : 3}"/>`; if (!(i % 2)) yl += `<text x="${x}" y="470" fill="#fff" fill-opacity=".55" font-size="22" text-anchor="middle" font-family="sans-serif" font-weight="700">${i <= 10 ? i * 5 : 100 - i * 5}</text>`; }
    return `<rect width="${W}" height="${H}" fill="#2f7d3a"/>${Array.from({ length: 10 }, (_, i) => `<rect x="${80 + i * 78}" y="0" width="39" height="500" fill="#2a7334"/>`).join('')}
      <rect x="0" y="0" width="80" height="500" fill="rgba(251,124,107,.55)"/><rect x="860" y="0" width="80" height="500" fill="rgba(45,212,191,.55)"/>${yl}
      <rect x="2" y="2" width="936" height="496" fill="none" stroke="#fff" stroke-width="4"/>`;
  }
  if (sp === 'NHL') return `<rect width="${W}" height="${H}" rx="120" fill="#eef4fb" stroke="#9aa9bd" stroke-width="6"/>
      <line x1="470" y1="0" x2="470" y2="500" stroke="#e11d48" stroke-width="8" stroke-opacity=".75"/><line x1="320" y1="0" x2="320" y2="500" stroke="#2563eb" stroke-width="10" stroke-opacity=".7"/><line x1="620" y1="0" x2="620" y2="500" stroke="#2563eb" stroke-width="10" stroke-opacity=".7"/>
      <line x1="60" y1="20" x2="60" y2="480" stroke="#e11d48" stroke-width="3"/><line x1="880" y1="20" x2="880" y2="480" stroke="#e11d48" stroke-width="3"/>
      <circle cx="470" cy="250" r="55" fill="none" stroke="#2563eb" stroke-width="3"/><path d="M60 225 a25 25 0 0 1 0 50" fill="#93c5fd" fill-opacity=".6"/><path d="M880 225 a25 25 0 0 0 0 50" fill="#93c5fd" fill-opacity=".6"/>`;
  return `<rect width="${W}" height="${H}" fill="#2e7d32"/>${Array.from({ length: 8 }, (_, i) => `<rect x="${i * 117.5}" y="0" width="58.75" height="500" fill="#2a722e"/>`).join('')}
      <rect x="6" y="6" width="928" height="488" fill="none" stroke="#fff" stroke-width="4"/><line x1="470" y1="6" x2="470" y2="494" stroke="#fff" stroke-width="4"/><circle cx="470" cy="250" r="70" fill="none" stroke="#fff" stroke-width="4"/>
      <rect x="6" y="130" width="130" height="240" fill="none" stroke="#fff" stroke-width="4"/><rect x="804" y="130" width="130" height="240" fill="none" stroke="#fff" stroke-width="4"/>`;
}
function sbBroadcast(ev, s) {
  const host = $('sbBroad'); if (!host) return;
  if (ev.sport === 'NFL' || ev.sport === 'CFB') { let T = null; try { T = sbNflTeams(ev, s); } catch {} if (T) { SBN.paused = false; SBN.done = false; return sbNflBroadcast(ev, s, T); } }
  if (ev.sport === 'NBA' || ev.sport === 'CBB') { let T = null; try { T = sbNbaTeams(ev, s); } catch {} if (T) { SBN.paused = false; SBN.done = false; return sbNbaBroadcast(ev, s, T); } }   // full players + box score
  const n = s.n, rng = mulberry32((hashStr(ev.eventId) ^ (SB.pick * 2654435761)) >>> 0), idx = Math.floor(rng() * n);
  const a = s.simA[idx], h = s.simH[idx], sc = sbGameScript(ev, a, h, (hashStr(ev.eventId) + idx) >>> 0), per = sc.per, sp = ev.sport;
  const nPl = sp === 'NBA' || sp === 'CBB' ? 5 : sp === 'NHL' ? 6 : 11;
  const fav = s.pHome >= s.pAway ? { ab: ev.homeAbbr, p: s.pHome } : { ab: ev.awayAbbr, p: s.pAway };
  host.innerHTML = `<div class="sb-tv">
    <div class="sb-crowd"></div>
    <div class="sb-stage"><svg class="sb-court" viewBox="0 0 940 500" preserveAspectRatio="none">${sbCourtSvg(sp)}<g id="sbPlayers">${
      Array.from({ length: nPl * 2 }, (_, i) => { const home = i >= nPl; return `<g class="sb-pl"><ellipse rx="15" ry="6" cy="16" fill="rgba(0,0,0,.28)"/><circle r="13" fill="${home ? SB_TEAL : SB_CORAL}" stroke="${home ? '#0f766e' : '#9f1239'}" stroke-width="3"/><text y="5" text-anchor="middle" font-size="13" font-weight="800" fill="#0b1220" font-family="sans-serif">${(i % nPl) + 1}</text></g>`; }).join('')
    }<circle id="sbBall" r="7" fill="#f97316" stroke="#7c2d12" stroke-width="2"/></g><g id="sbPops"></g></svg></div>
    <div class="sb-slip"><div class="xs muted">MODEL · ${n.toLocaleString()} SIMS</div><div><b>${esc(fav.ab)} to win</b> <span class="mono" style="color:#4ade80">${pct(fav.p)}</span></div><div class="xs muted">Sim #${(idx + 1).toLocaleString()} of ${n.toLocaleString()} shown</div></div>
    <div class="sb-mini mono"><div><span>${esc(ev.awayAbbr)}</span><b id="sbMa">0</b></div><div><span>${esc(ev.homeAbbr)}</span><b id="sbMh">0</b></div><div class="xs" id="sbMp">${per.lab}1</div></div>
    <div class="sb-bug"><div class="sb-tm" style="--c:${SB_CORAL}"><span>${esc(ev.awayAbbr)}</span><b id="sbBa">0</b></div><div class="sb-tm" style="--c:${SB_TEAL}"><span>${esc(ev.homeAbbr)}</span><b id="sbBh">0</b></div>
      <div class="sb-clk"><span id="sbBp">${per.lab}1</span><b id="sbBc">${per.clock === 'up' ? "0'" : per.len + ':00'}</b></div><div class="sb-tick" id="sbTick">SIMULATED GAME · MODEL RATINGS ONLY · NO BETTING LINES</div></div>
  </div>
  <table class="sb-ls mono"><thead><tr><th></th>${Array.from({ length: per.n }, (_, i) => `<th>${per.lab}${i + 1}</th>`).join('')}<th>F</th></tr></thead>
    <tbody><tr><td style="color:${SB_CORAL}">${esc(ev.awayAbbr)}</td>${sc.line.a.map((v, i) => `<td data-lq="a${i}">·</td>`).join('')}<td data-lq="aF">·</td></tr>
    <tr><td style="color:${SB_TEAL}">${esc(ev.homeAbbr)}</td>${sc.line.h.map((v, i) => `<td data-lq="h${i}">·</td>`).join('')}<td data-lq="hF">·</td></tr></tbody></table>`;
  sbAnimateGame(ev, sc, a, h, nPl);
}
function sbAnimateGame(ev, sc, A, H, nPl) {
  const token = ++SB.anim, per = sc.per, perMs = 3200, total = per.n * perMs;
  const reduce = false;   // the sample game is the point of this view: always play it (Windows 'animation effects off' used to skip it)
  const pls = [...document.querySelectorAll('#sbPlayers .sb-pl')], ball = $('sbBall'), pops = $('sbPops');
  const rng = mulberry32(hashStr(ev.eventId) + A * 31 + H);
  const ph = pls.map(() => [rng() * 6.28, rng() * 6.28, 0.6 + rng() * 0.8]);
  // formation in the attacking half (fractions of the court), mirrored for defence
  const spot = i => { const k = i % nPl; return [0.18 + 0.55 * ((k * 0.618) % 1), 0.12 + 0.76 * (((k + 0.5) / nPl))]; };
  const pos = pls.map((_, i) => [i < nPl ? 300 : 640, 250]);
  let poss = 'a', handler = 0, lastPass = 0, done = 0, sa = 0, sh = 0, curP = -1;
  const setTxt = (id, v) => { const el = $(id); if (el && el.textContent !== String(v)) el.textContent = v; };
  const paintLine = (upto, final) => {
    for (let i = 0; i < per.n; i++) for (const sd of ['a', 'h']) { const td = document.querySelector(`[data-lq="${sd}${i}"]`); if (td) td.textContent = i < upto ? sc.line[sd][i] : i === upto && !final ? '…' : '·'; }
    for (const [sd, v] of [['a', A], ['h', H]]) { const td = document.querySelector(`[data-lq="${sd}F"]`); if (td) { td.textContent = final ? v : '·'; td.classList.toggle('b', final); } }
  };
  if (reduce) { setTxt('sbBa', A); setTxt('sbBh', H); setTxt('sbMa', A); setTxt('sbMh', H); setTxt('sbBp', 'FINAL'); setTxt('sbBc', ''); paintLine(per.n, true); return; }
  const t0 = performance.now();
  const frame = now => {
    if (token !== SB.anim || !document.body.contains(ball)) return;
    const el = Math.min(total, now - t0), gt = el / perMs;          // game time in periods
    while (done < sc.plays.length && sc.plays[done].t <= gt) {
      const p = sc.plays[done++];
      if (p.side === 'a') sa += p.v; else sh += p.v;
      poss = p.side === 'a' ? 'h' : 'a';                               // after a score the other team gets the ball
      const gx = p.side === 'a' ? 880 : 60;
      pops.insertAdjacentHTML('beforeend', `<text x="${gx}" y="200" text-anchor="middle" font-size="40" font-weight="900" fill="${p.side === 'a' ? SB_CORAL : SB_TEAL}" stroke="#0b1220" stroke-width="2" class="sb-pop">+${p.v}</text>`);
      const pop = pops.lastElementChild; setTimeout(() => pop?.remove(), 900);
    }
    const pIdx = Math.min(per.n - 1, Math.floor(gt));
    if (pIdx !== curP) { curP = pIdx; setTxt('sbBp', `${per.lab}${pIdx + 1}`); setTxt('sbMp', `${per.lab}${pIdx + 1}`); paintLine(pIdx, false); }
    const left = (1 - (gt - pIdx)) * per.len;
    setTxt('sbBc', per.clock === 'up' ? `${Math.floor((gt) * per.len)}'` : `${Math.floor(left)}:${String(Math.floor((left % 1) * 60)).padStart(2, '0')}`);
    setTxt('sbBa', sa); setTxt('sbBh', sh); setTxt('sbMa', sa); setTxt('sbMh', sh);
    // players: the team with the ball sets up in its attacking half, defenders shadow between them and the goal
    const t = now / 1000, att = poss === 'a' ? 1 : -1;               // away attacks right (+x), home attacks left
    pls.forEach((g, i) => {
      const mine = i < nPl ? 'a' : 'h', on = mine === poss, [fx, fy] = spot(i), w = ph[i];
      let x, y;
      if (on) { const ax = att > 0 ? 470 + fx * 430 : 470 - fx * 430; x = ax; y = 30 + fy * 440; }
      else { const ox = pos[(i + nPl) % (2 * nPl)]; x = ox[0] + att * 34; y = ox[1] + 12; }
      x += Math.sin(t * w[2] + w[0]) * 26; y += Math.cos(t * w[2] * 0.9 + w[1]) * 22;
      pos[i][0] += (x - pos[i][0]) * 0.06; pos[i][1] += (y - pos[i][1]) * 0.06;
      g.setAttribute('transform', `translate(${pos[i][0].toFixed(1)} ${pos[i][1].toFixed(1)})`);
    });
    if (t - lastPass > 0.7) { handler = Math.floor(rng() * nPl); lastPass = t; }
    const hp = pos[(poss === 'a' ? 0 : nPl) + handler];
    const bx = +ball.getAttribute('cx') || 470, by = +ball.getAttribute('cy') || 250;
    ball.setAttribute('cx', (bx + (hp[0] + 10 - bx) * 0.2).toFixed(1)); ball.setAttribute('cy', (by + (hp[1] - 12 - by) * 0.2).toFixed(1));
    if (el >= total) { setTxt('sbBa', A); setTxt('sbBh', H); setTxt('sbMa', A); setTxt('sbMh', H); setTxt('sbBp', 'FINAL'); setTxt('sbMp', 'FINAL'); setTxt('sbBc', ''); paintLine(per.n, true);
      const tk = $('sbTick'); if (tk) tk.textContent = `FINAL · ${H > A ? ev.homeAbbr : A > H ? ev.awayAbbr : 'DRAW'}${A !== H ? ` WINS ${Math.max(A, H)}–${Math.min(A, H)}` : ` ${A}–${H}`} · THIS IS ONE OF ${SB.sim.n.toLocaleString()} SIMS`; return; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}


/* ---------- 2b. NBA sample game: a full play-by-play built from the model's own player projections ----------
   The final score is one of the 20,000 sims. The engine splits it into possessions that alternate from the opening tip and
   credits each play to a real player: shots by projected points / threes, assists by projected assists, rebounds by
   projected rebounds, steals and blocks by each player's rate. On-court fives follow a simple rotation (starters open and
   close each quarter, the bench plays the middle stretch). Nothing here touches the betting lines or the odds API. */
const SBN = { speed: 2, paused: false, tok: 0 };
function sbNbaTeams(ev, s) {
  let rows = (s.players || []).filter(r => /^nba_(pts|reb|ast|3pm|stl|blk)$/.test(r.market));
  // the Simulator only publishes player rows once the roster check passes; the sample game always wants players,
  // so build them straight from the model's player projections, then from the plain roster, then generic positions
  if (ev.sport === 'NBA' && new Set(rows.filter(r => r.market === 'nba_pts').map(r => r.team)).size < 2) { try { rows = playerMarkets(ev, s).filter(r => /^nba_(pts|reb|ast|3pm|stl|blk)$/.test(r.market)); } catch { rows = []; } }
  const synth = side => {
    const tid = side === 'a' ? ev.awayTeamId : ev.homeTeamId, abbr = side === 'a' ? ev.awayAbbr : ev.homeAbbr, teamPts = side === 'a' ? s.avgAway : s.avgHome;
    const SH = [0.21, 0.17, 0.15, 0.13, 0.11, 0.08, 0.07, 0.05, 0.03], POS = ['PG', 'SG', 'SF', 'PF', 'C', '6th', '7th', '8th', '9th'];
    let ro = teamRoster(ev.sport, tid).filter(r => !['out', 'inactive'].includes(effStatus(r)));
    const gi = g => g === 'G' ? 0 : g === 'F' ? 1 : g === 'C' ? 2 : 1; ro = ro.slice(0, 9);
    if (ro.length >= 5) { const st = ro.slice(0, 5).sort((x, y) => gi(x.group) - gi(y.group)); ro = [...st, ...ro.slice(5)]; }
    return Array.from({ length: 9 }, (_, i) => { const r = ro[i], big = i === 4 || i === 3 || r?.group === 'C', grd = i < 2 || r?.group === 'G';
      return { id: r ? String(r.playerId) : `${abbr}-${i}`, name: r ? r.playerName : `${abbr} ${POS[i]}`, slot: i < 5 ? `S${i + 1}` : `B${i - 4}`, pts: teamPts * SH[i], reb: (big ? 9 : grd ? 3.5 : 5.5) * (i < 5 ? 1 : 0.5), ast: (grd ? 6 : big ? 2 : 3) * (i < 5 ? 1 : 0.5), tpm: grd ? 2.2 : big ? 0.3 : 1.5, stl: 0.8, blk: big ? 1.2 : 0.4, jersey: r?.jersey || '' }; });
  };
  const out = {};
  for (const side of ['a', 'h']) {
    const abbr = side === 'a' ? ev.awayAbbr : ev.homeAbbr, tid = side === 'a' ? ev.awayTeamId : ev.homeTeamId, by = new Map();
    for (const r of rows) {
      if (r.team !== abbr) continue;
      const p = by.get(r.playerId) || { id: String(r.playerId), name: r.name, slot: r.slot || '', pts: 0, reb: 0, ast: 0, tpm: 0, stl: 0.6, blk: 0.4 };
      const k = { nba_pts: 'pts', nba_reb: 'reb', nba_ast: 'ast', nba_3pm: 'tpm', nba_stl: 'stl', nba_blk: 'blk' }[r.market];
      p[k] = r.mean || 0; if (!p.slot && r.slot) p.slot = r.slot; if (r.mx?.min > 0) p.min = r.mx.min; by.set(r.playerId, p);
    }
    let list = [...by.values()].filter(p => p.pts > 0.3);
    if (list.length < 5) list = synth(side);
    for (const p of list) { const reg = REG.players.get(playerKey('NBA', tid, p.id)); p.jersey = p.jersey || reg?.jersey || ''; p.short = p.name.split(' ').slice(-1)[0].replace(/^(Jr\.?|Sr\.?|II|III|IV)$/, '') || p.name.split(' ').slice(-2, -1)[0] || p.name; if (/^(Jr\.?|Sr\.?|II|III|IV)$/.test(p.name.split(' ').slice(-1)[0])) p.short = p.name.split(' ').slice(-2, -1)[0]; }
    const st = list.filter(p => /^S\d/.test(p.slot)).sort((x, y) => x.slot.localeCompare(y.slot));
    const rest = list.filter(p => !st.includes(p)).sort((x, y) => y.pts - x.pts);
    while (st.length < 5 && rest.length) st.push(rest.shift());
    if (st.length < 5) return null;
    // court spots: the ball-handler (most assists) at the top, bigs (most rebounds) inside
    const five = st.slice(0, 5).sort((x, y) => y.ast - x.ast), pg = five.shift(); five.sort((x, y) => x.reb - y.reb);
    out[side] = { abbr, starters: [pg, ...five], bench: rest.slice(0, 5), all: list };
    out[side].rot = sbNbaRotation(out[side], SB_PERIODS(ev.sport));
  }
  return out;
}
// minute-by-minute rotation that follows each player's projected minutes: starters open each half and close the game,
// everyone else comes in when he is furthest behind his minutes (with a little stickiness, so lineups don't flicker)
function sbNbaRotation(T, per) {
  const L = [...T.starters, ...T.bench], G = Math.round(per.n * per.len); if (L.length < 5 || !(G > 0)) return null;
  const full = per.len * per.n, isSt = p => T.starters.includes(p);
  let m = L.map(p => p.min > 0 ? p.min : isSt(p) ? full * 0.68 : full * 0.3);
  for (let it = 0; it < 4; it++) { const tot = m.reduce((a, b) => a + b, 0); m = m.map(x => Math.min(full - 3, x * 5 * full / tot)); }
  const tgt = new Map(L.map((p, i) => [p, m[i] * G / full])), played = new Map(L.map(p => [p, 0]));
  const closers = [...L].sort((a, b) => tgt.get(b) - tgt.get(a)).slice(0, 5), half = Math.round(per.n / 2) * per.len;
  const order = five => { const f = five.slice().sort((x, y) => y.ast - x.ast), pg = f.shift(); f.sort((x, y) => x.reb - y.reb); return [pg, ...f]; };
  const rot = []; let cur = T.starters.slice(0, 5);
  for (let k = 0; k < G; k++) {
    if (k === 0 || (per.n >= 2 && k === half)) cur = T.starters.slice(0, 5);
    else if (k >= G - 3) cur = closers.slice();
    else {
      const need = p => tgt.get(p) * (k + 1) / G - played.get(p);
      for (let sw = 0; sw < 3; sw++) {
        const off = L.filter(p => !cur.includes(p)).sort((a, b) => need(b) - need(a))[0], on = cur.slice().sort((a, b) => need(a) - need(b))[0];
        if (!off || need(off) - need(on) < 1.5) break;
        cur = cur.map(p => p === on ? off : p);
      }
    }
    for (const p of cur) played.set(p, played.get(p) + 1);
    rot.push(order(cur));
  }
  return { per, G, rot };
}
// who is on the floor at game time t (in periods): starters open and close every quarter, the bench plays the middle
function sbNbaFive(T, t) {
  if (T.rot?.rot?.length) { const R2 = T.rot; return R2.rot[Math.max(0, Math.min(R2.G - 1, Math.floor(t * R2.per.len)))]; }
  const f = t % 1, b = T.bench, s = T.starters.slice();
  if (b.length >= 3 && f > 0.5 && f < 0.78) { s[1] = b[0]; s[3] = b[1]; s[4] = b[2]; }
  else if (b.length >= 2 && f > 0.34 && f < 0.5) { s[2] = b[0] === s[2] ? s[2] : b.length > 3 ? b[3] : s[2]; s[4] = b[1]; }
  else if (b.length >= 2 && f > 0.18 && f < 0.34) s[0] = b.length > 3 ? b[3] : b[0];   // the point guard gets a breather too (≈40 min, not 48)
  return s;
}
function sbNbaScript(ev, s, a, h, seed, T) {
  const rng = mulberry32(seed), per = SB_PERIODS(ev.sport);
  const pickW = (arr, w) => { const ws = arr.map(w), tot = ws.reduce((x, y) => x + y, 0); let r = rng() * tot; for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
  // 1. scoring outcomes per team (threes, twos, free-throw trips) that add up exactly to the sim's final score
  const outcomes = side => {
    const pts = side === 'a' ? a : h, u = sbSplitUnits('NBA', pts, rng), o = [];
    let ones = u.filter(x => x === 1).length;
    for (const v of u) if (v > 1) o.push({ kind: 'make', pts: v });
    while (ones >= 2) { o.push({ kind: 'ft', pts: 2, of: 2 }); ones -= 2; }
    if (ones) { const two = o.find(x => x.kind === 'make' && x.pts === 2 && !x.and1); if (two && rng() < 0.6) two.and1 = true; else o.push({ kind: 'ft', pts: 1, of: 2 }); }
    return o;
  };
  const oA = outcomes('a'), oH = outcomes('h');
  // 2. possessions: pace from the projected total, never fewer than the scoring plays need
  let P = Math.round((a + h) / 2 / 1.13); P = Math.max(P, oA.length + 6, oH.length + 6);
  const spread = (sc, n) => {          // scoring + empty possessions, evenly spread through the game (jittered)
    const empty = Array.from({ length: n - sc.length }, () => { const r = rng(); return r < 0.15 ? { kind: 'to' } : { kind: 'miss' }; });
    for (let i = sc.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [sc[i], sc[j]] = [sc[j], sc[i]]; }
    const keyed = [...sc.map((x, i) => [(i + rng()) / sc.length, x]), ...empty.map((x, i) => [(i + rng()) / empty.length, x])];
    return keyed.sort((x, y) => x[0] - y[0]).map(x => x[1]);
  };
  const lA = spread(oA, P), lH = spread(oH, P);
  // 3. opening tip
  const tip = tipFor(ev) || { pAway: 0.5 };
  const jumper = side => { const t = T[side], want = side === 'a' ? tip.away : tip.home; return (want && t.starters.find(p => p.id === String(want.id))) || t.starters.slice().sort((x, y) => y.reb - x.reb)[0]; };
  const jA = jumper('a'), jH = jumper('h'), tipW = rng() < (tip.pAway ?? 0.5) ? 'a' : 'h';
  const plays = [{ kind: 'tip', side: tipW, jA, jH, t: 0, to: pickW(T[tipW].starters.filter(p => p !== (tipW === 'a' ? jA : jH)), p => p.ast + 1) }];
  // 4. walk the alternating possessions and credit players
  const seq = []; for (let i = 0; i < P; i++) { seq.push(tipW === 'a' ? ['a', lA[i]] : ['h', lH[i]]); seq.push(tipW === 'a' ? ['h', lH[i]] : ['a', lA[i]]); }
  const N = seq.length;
  // each team's first shot of the sample game goes to a starter in proportion to who really took it in recent games
  const fsCnt = { a: firstShotStats(ev.awayTeamId).cnt, h: firstShotStats(ev.homeTeamId).cnt }, fsDone = { a: false, h: false };
  const firstShooter = (side, off) => pickW(off.filter(q => T[side].starters.includes(q)).length ? off.filter(q => T[side].starters.includes(q)) : off, q => (fsCnt[side][q.id] || 0) + 1);
  seq.forEach(([side, o], i) => {
    const t = Math.min(per.n - 1e-6, (i + 0.5) / N * per.n), off = sbNbaFive(T[side], t), def = sbNbaFive(T[side === 'a' ? 'h' : 'a'], t), opp = side === 'a' ? 'h' : 'a';
    const p = { ...o, side, t, off, def };
    const pm = q => q.min > 0 ? 36 / Math.max(8, q.min) : 1;   // per-minute: a 40-minute starter isn't also handed a 40-minute share of every shot
    const two = q => pm(q) * Math.max(0.3, q.pts * 0.83 - 3 * q.tpm) / 2;
    const firstFga = !fsDone[side] && (o.kind === 'make' || o.kind === 'miss'); if (firstFga) fsDone[side] = true;
    if (o.kind === 'make') {
      p.shooter = firstFga ? firstShooter(side, off) : pickW(off, q => o.pts === 3 ? pm(q) * (q.tpm + 0.04) : two(q));
      if (rng() < (o.pts === 3 ? 0.84 : 0.56)) p.ast = pickW(off.filter(q => q !== p.shooter), q => pm(q) * (q.ast + 0.15));
      if (o.pts === 2 && !firstFga && rng() < 0.08) { p.putback = true; p.ast = null; p.firstMiss = pickW(off.filter(q => q !== p.shooter), q => pm(q) * q.pts); }
    } else if (o.kind === 'ft') {
      p.shooter = pickW(off, q => pm(q) * (q.pts + 0.5));
      if (o.pts === 1) p.reb = rng() < 0.8 ? { side: opp, by: pickW(def, q => pm(q) * (q.reb + 0.2)) } : { side, by: pickW(off, q => pm(q) * (q.reb + 0.2)) };
    } else if (o.kind === 'miss') {
      p.shooter = firstFga ? firstShooter(side, off) : pickW(off, q => pm(q) * (q.pts + 0.5)); p.three = rng() < 0.4;
      if (!p.three && rng() < 0.12) p.blk = pickW(def, q => pm(q) * (q.blk + 0.05));
      if (rng() < 0.22) { p.oreb = pickW(off, q => pm(q) * (q.reb + 0.2)); p.second = pickW(off, q => pm(q) * (q.pts + 0.5)); }
      p.reb = { side: opp, by: pickW(def, q => pm(q) * (q.reb + 0.2)) };
    } else if (o.kind === 'to') {
      p.lost = pickW(off, q => pm(q) * (q.ast * 0.6 + q.pts * 0.08 + 0.2));
      if (rng() < 0.55) p.stl = pickW(def, q => pm(q) * (q.stl + 0.1));
    }
    plays.push(p);
  });
  // first basket = first made field goal; first shot = first field-goal attempt
  const fb = plays.find(x => x.kind === 'make'), fs = plays.find(x => x.kind === 'make' || x.kind === 'miss');
  const line = { a: Array(per.n).fill(0), h: Array(per.n).fill(0) };
  for (const x of plays) if (x.kind === 'make' || x.kind === 'ft') line[x.side][Math.floor(x.t)] += x.pts + (x.and1 ? 1 : 0);
  return { plays, per, line, tipW, jA, jH, fb, fs: fs ? (fs.putback ? fs.firstMiss : fs.shooter) : null, fsSide: fs?.side, N };
}
const sbClock = (t, per) => { const left = (1 - (t % 1)) * per.len, m = Math.floor(left), sec = Math.floor((left - m) * 60); return `${per.lab}${Math.min(per.n, Math.floor(t) + 1)} ${m}:${String(sec).padStart(2, '0')}`; };
function sbNbaText(x, ev, per) {
  const nm = p => p ? esc(p.short) : '?', ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  if (x.kind === 'tip') return `Tip-off: ${nm(x.jA)} vs ${nm(x.jH)} → <b>${ab(x.side)}</b> ball (${nm(x.to)})`;
  if (x.kind === 'make') return `${x.putback ? `${nm(x.firstMiss)} misses, ` : ''}<b>${nm(x.shooter)}</b> ${x.putback ? 'putback' : x.pts === 3 ? 'makes 3PT' : 'makes 2PT'}${x.and1 ? ' + and-one' : ''}${x.ast ? ` (${nm(x.ast)} ast)` : ''}`;
  if (x.kind === 'ft') return `<b>${nm(x.shooter)}</b> makes ${x.pts} of 2 free throws${x.reb ? ` · ${nm(x.reb.by)} reb` : ''}`;
  if (x.kind === 'miss') return `${nm(x.shooter)} misses ${x.three ? '3PT' : '2PT'}${x.blk ? ` (${nm(x.blk)} blk)` : ''}${x.oreb ? ` · ${nm(x.oreb)} off. reb, ${nm(x.second)} misses` : ''} · ${nm(x.reb.by)} reb`;
  if (x.kind === 'to') return `${nm(x.lost)} turnover${x.stl ? ` (${nm(x.stl)} stl)` : ''}`;
  return '';
}
function sbNbaCredit(box, x) {
  const B = id => box[id] || (box[id] = { pts: 0, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, fgm: 0, fga: 0 });
  if (x.kind === 'make') { const s = B(x.shooter.id); s.pts += x.pts + (x.and1 ? 1 : 0); s.fgm++; s.fga++; if (x.pts === 3) s.tpm++; if (x.ast) B(x.ast.id).ast++; if (x.putback) { B(x.firstMiss.id).fga++; B(x.shooter.id).reb++; } }
  else if (x.kind === 'ft') { B(x.shooter.id).pts += x.pts; if (x.reb) B(x.reb.by.id).reb++; }
  else if (x.kind === 'miss') { B(x.shooter.id).fga++; if (x.blk) B(x.blk.id).blk++; if (x.oreb) { B(x.oreb.id).reb++; B(x.second.id).fga++; } B(x.reb.by.id).reb++; }
  else if (x.kind === 'to') { if (x.stl) B(x.stl.id).stl++; }
}
function sbNbaBoxHtml(ev, T, box, five, side) {
  const t = T[side], ab = side === 'a' ? ev.awayAbbr : ev.homeAbbr, col = side === 'a' ? SB_CORAL : SB_TEAL;
  const ppl = [...t.starters, ...t.bench], on = new Set((five || []).map(p => p.id));
  const tot = { pts: 0, reb: 0, ast: 0, tpm: 0, stl: 0, blk: 0, fgm: 0, fga: 0 };
  const rows = ppl.map((p, i) => { const b = box[p.id] || {}; for (const k in tot) tot[k] += b[k] || 0;
    return `<tr class="${on.has(p.id) ? 'on' : ''}${i === 5 ? ' bn' : ''}"><td><i class="sb-oc" style="background:${on.has(p.id) ? col : 'transparent'}"></i>${p.jersey ? `<span class="muted">#${esc(p.jersey)}</span> ` : ''}${esc(p.name)}${i < 5 ? '' : ''}</td><td class="b">${b.pts || 0}</td><td>${b.reb || 0}</td><td>${b.ast || 0}</td><td>${b.tpm || 0}</td><td>${b.stl || 0}</td><td>${b.blk || 0}</td><td class="muted">${b.fgm || 0}-${b.fga || 0}</td><td class="muted">${p.pts.toFixed(1)}</td></tr>`; }).join('');
  return `<div class="sb-box"><div class="sb-boxh" style="border-color:${col}"><b style="color:${col}">${esc(ab)}</b></div><div class="sb-tbl"><table class="xs mono"><thead><tr><th>Player</th><th>PTS</th><th>REB</th><th>AST</th><th>3PM</th><th>STL</th><th>BLK</th><th>FG</th><th title="the model's projected points for this player">Proj</th></tr></thead><tbody>${rows}
    <tr class="tot"><td>Team</td><td class="b">${tot.pts}</td><td>${tot.reb}</td><td>${tot.ast}</td><td>${tot.tpm}</td><td>${tot.stl}</td><td>${tot.blk}</td><td class="muted">${tot.fgm}-${tot.fga}</td><td></td></tr></tbody></table></div></div>`;
}
function sbNbaBroadcast(ev, s, T) {
  const host = $('sbBroad'), n = s.n, rng = mulberry32((hashStr(ev.eventId) ^ (SB.pick * 2654435761)) >>> 0), idx = Math.floor(rng() * n);
  const a = s.simA[idx], h = s.simH[idx], sc = sbNbaScript(ev, s, a, h, (hashStr(ev.eventId) + idx * 7919) >>> 0, T), per = sc.per;
  const fav = s.pHome >= s.pAway ? { ab: ev.homeAbbr, p: s.pHome } : { ab: ev.awayAbbr, p: s.pAway };
  const dot = (side, k) => { const c = side === 'h' ? SB_TEAL : SB_CORAL, d = side === 'h' ? '#0f766e' : '#9f1239';
    return `<g class="sb-pl" data-pl="${side}${k}"><ellipse rx="13" ry="4" fill="rgba(0,0,0,.35)"/>
      <g class="sb-legs"><rect x="-7" y="-13" width="5" height="13" rx="2" fill="${d}"/><rect x="2" y="-13" width="5" height="13" rx="2" fill="${d}"/></g>
      <rect x="-11" y="-36" width="22" height="25" rx="6" fill="${c}" stroke="${d}" stroke-width="2"/><rect x="-14" y="-34" width="4" height="13" rx="2" fill="${c}"/><rect x="10" y="-34" width="4" height="13" rx="2" fill="${c}"/>
      <circle cy="-43" r="7" fill="#94a3b8" stroke="#475569" stroke-width="1.5"/>
      <text class="sb-jn" y="-19" text-anchor="middle" font-size="11" font-weight="900" fill="#0b1220" font-family="sans-serif"></text>
      <text class="sb-nm" y="-55" text-anchor="middle" font-size="11" font-weight="800" fill="#fff" stroke="rgba(0,0,0,.7)" stroke-width="3" paint-order="stroke" font-family="sans-serif"></text></g>`; };
  host.innerHTML = `<div class="sb-tv">
    <div class="sb-crowd"></div>
    <div class="sb-stage"><svg class="sb-court" viewBox="0 0 940 500" preserveAspectRatio="none">${sbCourtSvg(ev.sport, ev)}
      </svg><svg class="sb-sprites" id="sbSprites"><defs><pattern id="sbStripe" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#f8fafc"/><rect width="3" height="6" fill="#111827"/></pattern></defs>
      <g id="sbBench">${['a', 'h'].map(sd => Array.from({ length: 6 }, (_, k) => `<g class="sb-bp" data-bx="${(sd === 'a' ? 150 : 640) + k * 30}"><rect x="-8" y="-20" width="16" height="16" rx="4" fill="${sd === 'h' ? SB_TEAL : SB_CORAL}" opacity=".75"/><circle cy="-25" r="5" fill="#94a3b8" opacity=".85"/><rect x="-11" y="-6" width="22" height="5" rx="2" fill="#334155"/></g>`).join('')).join('')}</g>
      <g id="sbRefs">${[0, 1, 2].map(k => `<g class="sb-ref" data-ref="${k}"><ellipse rx="12" ry="4" fill="rgba(0,0,0,.3)"/><rect x="-6" y="-13" width="4" height="13" rx="2" fill="#111827"/><rect x="2" y="-13" width="4" height="13" rx="2" fill="#111827"/><rect x="-10" y="-35" width="20" height="23" rx="5" fill="url(#sbStripe)" stroke="#111827" stroke-width="1.5"/><circle cy="-41" r="6" fill="#94a3b8" stroke="#475569"/></g>`).join('')}</g>
      <ellipse id="sbBallSh" rx="6" ry="2.5" fill="rgba(0,0,0,.4)"/><g id="sbPlayers">${[0, 1, 2, 3, 4].map(k => dot('a', k)).join('')}${[0, 1, 2, 3, 4].map(k => dot('h', k)).join('')}</g>
      <circle id="sbBall" r="6" fill="#f97316" stroke="#7c2d12" stroke-width="1.5"/><g id="sbPops"></g></svg></div>
    <div class="sb-slip"><div class="xs muted">MODEL · ${n.toLocaleString()} SIMS</div><div><b>${esc(fav.ab)} to win</b> <span class="mono" style="color:#4ade80">${pct(fav.p)}</span></div><div class="xs muted">Sim #${(idx + 1).toLocaleString()} of ${n.toLocaleString()}</div></div>
    <div class="sb-mini mono"><div><span>${esc(ev.awayAbbr)}</span><b id="sbMa">0</b></div><div><span>${esc(ev.homeAbbr)}</span><b id="sbMh">0</b></div><div class="xs" id="sbMp">${per.lab}1</div></div>
    <div class="sb-feed" id="sbFeed"></div>
    ${(() => { const t = tipFor(ev); if (!t || !t.known) return ''; const r = j => j ? `${esc(j.name.split(' ').slice(-1)[0])} <span class="mono">${j.w}-${j.n - j.w}</span>` : '?'; const fav = t.pHome >= t.pAway ? ev.homeAbbr : ev.awayAbbr;
      return `<div class="sb-jb" id="sbJb"><div class="sb-jbt">JUMP BALL</div><div><span style="color:${SB_CORAL}">${r(t.away)}</span> <span class="muted">vs</span> <span style="color:${SB_TEAL}">${r(t.home)}</span></div><div class="xs">${esc(fav)} wins the tip <b>${pct(Math.max(t.pHome, t.pAway), 0)}</b></div></div>`; })()}
    <div class="sb-bug"><div class="sb-tm" style="--c:${SB_CORAL}"><span>${esc(ev.awayAbbr)}</span><b id="sbBa">0</b></div><div class="sb-tm" style="--c:${SB_TEAL}"><span>${esc(ev.homeAbbr)}</span><b id="sbBh">0</b></div>
      <div class="sb-clk"><span id="sbBp">${per.lab}1</span><b id="sbBc">${per.len}:00</b></div><div class="sb-tick" id="sbTick">TIP-OFF</div></div>
  </div>
  <div class="sb-ctl"><button type="button" class="btn-soft xs on" data-sbc="play" id="sbPlay">▶ Play</button><button type="button" class="btn-soft xs" data-sbc="pause" id="sbPause">⏸ Pause</button>${[1, 2, 4, 8].map(v => `<button type="button" class="btn-soft xs ${SBN.speed === v ? 'on' : ''}" data-sbc="${v}">${v}×</button>`).join('')}<button type="button" class="btn-soft xs" data-sbc="end">⏭ Final</button></div>
  ${tipStats().games ? `<div class="sb-tipwrap"><div class="xs muted sb-tiplab">🏀 Tip-off · real data (same as Jump tips)</div>${sbTipCard(ev, tipStats(), false)}</div>` : ''}
  <div class="sb-facts">
    <div class="sb-fact"><div class="xs muted">Jump ball (this sim)</div><div><b>${esc(sc.jA.name)}</b> vs <b>${esc(sc.jH.name)}</b></div><div class="xs" id="sbTipRes">…</div></div>
    <div class="sb-fact"><div class="xs muted">First shot</div><div id="sbFsRes">…</div></div>
    <div class="sb-fact"><div class="xs muted">First basket</div><div id="sbFbRes">…</div></div>
  </div>
  <table class="sb-ls mono"><thead><tr><th></th>${Array.from({ length: per.n }, (_, i) => `<th>${per.lab}${i + 1}</th>`).join('')}<th>F</th></tr></thead>
    <tbody><tr><td style="color:${SB_CORAL}">${esc(ev.awayAbbr)}</td>${sc.line.a.map((v, i) => `<td data-lq="a${i}">·</td>`).join('')}<td data-lq="aF">·</td></tr>
    <tr><td style="color:${SB_TEAL}">${esc(ev.homeAbbr)}</td>${sc.line.h.map((v, i) => `<td data-lq="h${i}">·</td>`).join('')}<td data-lq="hF">·</td></tr></tbody></table>
  <div class="sb-boxes" id="sbBoxes"></div>
  <details class="sb-pbpw"><summary class="xs">Full play-by-play</summary><div class="sb-pbp xs" id="sbPbp"></div></details>`;
  sbNbaAnimate(ev, sc, a, h, T);
}
function sbNbaAnimate(ev, sc, A, H, T) {
  const token = ++SBN.tok; SB.anim++;
  const per = sc.per, plays = sc.plays, box = {}, ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  const dur = x => x.kind === 'tip' ? 4200 : x.kind === 'ft' ? 1500 : x.kind === 'to' ? 900 : x.oreb || x.putback ? 1700 : 1250;
  const starts = []; let acc = 0; for (const x of plays) { starts.push(acc); acc += dur(x); } const total = acc;
  const g = {}; for (const sd of ['a', 'h']) for (let k = 0; k < 5; k++) g[sd + k] = document.querySelector(`[data-pl="${sd}${k}"]`);
  const ball = $('sbBall'), sh = $('sbBallSh'), pops = $('sbPops');
  const pos = {}; for (const sd of ['a', 'h']) for (let k = 0; k < 5; k++) pos[sd + k] = [sd === 'a' ? 380 - k * 30 : 560 + k * 30, 120 + k * 65];
  const rim = sd => sd === 'a' ? [888, 250] : [52, 250];                 // away attacks the right basket, home the left
  const mir = (sd, [x, y]) => sd === 'a' ? [x, y] : [940 - x, y];
  const SPOTS = [[640, 250], [700, 92], [895, 38], [895, 462], [812, 330]];  // PG top, wing, two corners, big on the block
  let shown = -1, sA = 0, sH = 0, curP = -1, last = performance.now(), el = 0, bx = 470, by = 250, fbDone = false, fsDone = false, five = { a: T.a.starters, h: T.h.starters };
  const setTxt = (id, v) => { const e = $(id); if (e && e.textContent !== String(v)) e.textContent = v; };
  const paintBox = () => { const el = $('sbBoxes'); if (el) el.innerHTML = sbNbaBoxHtml(ev, T, box, five.a, 'a') + sbNbaBoxHtml(ev, T, box, five.h, 'h'); };
  const paintLine = (upto, final) => {
    for (let i = 0; i < per.n; i++) for (const sd of ['a', 'h']) { const td = document.querySelector(`[data-lq="${sd}${i}"]`); if (td) td.textContent = i < upto || final ? sc.line[sd][i] : i === upto ? '…' : '·'; }
    for (const [sd, v] of [['a', A], ['h', H]]) { const td = document.querySelector(`[data-lq="${sd}F"]`); if (td) { td.textContent = final ? v : '·'; td.classList.toggle('b', final); } }
  };
  const setFive = (sd, f) => { five[sd] = f; f.forEach((p, k) => { const e = g[sd + k]; if (!e) return; e.querySelector('.sb-jn').textContent = p.jersey || (k + 1); e.querySelector('.sb-nm').textContent = p.short; }); };
  setFive('a', T.a.starters); setFive('h', T.h.starters); paintBox();
  // the floor is tilted with CSS (rotateX 42° inside a 700px perspective); project floor points into the flat sprite layer
  const spr = $('sbSprites'), stage = spr.parentElement, TH = 42 * Math.PI / 180, PD = 700, refs = [...spr.querySelectorAll('.sb-ref')], bench = [...spr.querySelectorAll('.sb-bp')]; let benchDone = false;
  let SW = 1, SH = 1;
  const proj = (x, y) => { const u = x / 940 * SW, v = y / 500 * SH, yv = v - SH, Y = SH + yv * Math.cos(TH), Z = yv * Math.sin(TH), k = PD / (PD - Z);
    return [SW / 2 + (u - SW / 2) * k, SH / 2 + (Y - SH / 2) * k, k]; };
  const pop = (x, y, txt, col) => { [x, y] = proj(x, y); pops.insertAdjacentHTML('beforeend', `<text x="${x}" y="${y}" text-anchor="middle" font-size="30" font-weight="900" fill="${col}" stroke="#0b1220" stroke-width="2" paint-order="stroke" class="sb-pop">${txt}</text>`); const p = pops.lastElementChild; setTimeout(() => p?.remove(), 900); };
  const feed = (html, cls = '') => { const f = $('sbFeed'); if (f) { f.insertAdjacentHTML('afterbegin', `<div class="${cls}">${html}</div>`); while (f.children.length > 4) f.lastElementChild.remove(); }
    const pb = $('sbPbp'); if (pb) pb.insertAdjacentHTML('afterbegin', `<div>${html}</div>`); };
  const resolve = i => {           // the result of play i happens: score, credits, captions
    const x = plays[i];
    if (i >= 2) $('sbJb')?.classList.add('gone');
    if (x.kind === 'tip') { const r = $('sbTipRes'); if (r) r.innerHTML = `<b style="color:${x.side === 'a' ? SB_CORAL : SB_TEAL}">${esc(ab(x.side))}</b> wins the tip (${esc((x.side === 'a' ? sc.jA : sc.jH).short)})`; }
    else sbNbaCredit(box, x);
    if (x.kind === 'make' || x.kind === 'ft') { const v = x.pts + (x.and1 ? 1 : 0); if (x.side === 'a') sA += v; else sH += v; }
    if (!fsDone && (x.kind === 'make' || x.kind === 'miss')) { fsDone = true; const p = x.putback ? x.firstMiss : x.shooter, r = $('sbFsRes'); if (r) r.innerHTML = `<b>${esc(p.name)}</b> <span class="muted">(${esc(ab(x.side))})</span> ${x.kind === 'make' && !x.putback ? '<span style="color:#4ade80">made it</span>' : '<span class="muted">missed</span>'}`; }
    if (!fbDone && x.kind === 'make') { fbDone = true; const r = $('sbFbRes'); if (r) r.innerHTML = `<b>${esc(x.shooter.name)}</b> <span class="muted">(${esc(ab(x.side))}) · ${x.pts === 3 ? '3PT' : '2PT'} · ${sbClock(x.t, per)}</span>`; }
    feed(`<span class="muted">${x.kind === 'tip' ? `${per.lab}1 ${per.len}:00` : sbClock(x.t, per)}</span> ${sbNbaText(x, ev, per)}`, x.kind === 'make' || x.kind === 'ft' ? (x.side === 'a' ? 'ca' : 'ch') : '');
    setTxt('sbBa', sA); setTxt('sbBh', sH); setTxt('sbMa', sA); setTxt('sbMh', sH);
    setTxt('sbTick', sbNbaText(x, ev, per).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').toUpperCase());
    paintBox();
  };
  const finish = () => {
    for (let i = shown + 1; i < plays.length; i++) { const x = plays[i]; if (x.kind !== 'tip') sbNbaCredit(box, x); }
    if (shown < 0) { const r = $('sbTipRes'); if (r) r.innerHTML = `<b>${esc(ab(sc.tipW))}</b> wins the tip`; }
    if (!fsDone && sc.fs) { const r = $('sbFsRes'); if (r) r.innerHTML = `<b>${esc(sc.fs.name)}</b> <span class="muted">(${esc(ab(sc.fsSide))})</span>`; }
    if (!fbDone && sc.fb) { const r = $('sbFbRes'); if (r) r.innerHTML = `<b>${esc(sc.fb.shooter.name)}</b> <span class="muted">(${esc(ab(sc.fb.side))}) · ${sc.fb.pts === 3 ? '3PT' : '2PT'} · ${sbClock(sc.fb.t, per)}</span>`; }
    const pb = $('sbPbp'); if (pb && shown < plays.length - 1) pb.innerHTML = plays.map(x => `<div><span class="muted">${x.kind === 'tip' ? `${per.lab}1 ${per.len}:00` : sbClock(x.t, per)}</span> ${sbNbaText(x, ev, per)}</div>`).reverse().join('');
    shown = plays.length - 1; five = { a: T.a.starters, h: T.h.starters }; $('sbJb')?.classList.add('gone');
    setTxt('sbBa', A); setTxt('sbBh', H); setTxt('sbMa', A); setTxt('sbMh', H); setTxt('sbBp', 'FINAL'); setTxt('sbMp', 'FINAL'); setTxt('sbBc', ''); paintLine(per.n, true); paintBox();
    setTxt('sbTick', `FINAL · ${H > A ? ev.homeAbbr : ev.awayAbbr} WINS ${Math.max(A, H)}–${Math.min(A, H)} · ONE OF ${SB.sim.n.toLocaleString()} SIMS`);
    SBN.done = true; const pz = $('sbPause'); if (pz) pz.classList.remove('on'); const pl = $('sbPlay'); if (pl) { pl.textContent = '↻ Replay'; pl.classList.remove('on'); }
    // leave everyone on the floor (post-game spots) instead of an empty court
    SW = stage.clientWidth || 1; SH = stage.clientHeight || 1; spr.setAttribute('viewBox', `0 0 ${SW} ${SH}`);
    const base = SW / 940 * (SW < 560 ? 1.45 : 0.95);
    for (const id in g) { const e = g[id]; if (!e) continue; const k = +id[1], [px, py, dk] = proj(id[0] === 'a' ? 380 - k * 28 : 560 + k * 28, 150 + k * 50); e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk).toFixed(3)})`); }
    refs.forEach((e, r) => { const [px, py, dk] = proj(470, 60 + r * 160); e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk * 0.95).toFixed(3)})`); });
    bench.forEach(e => { const [px, py, dk] = proj(+e.dataset.bx, -26); e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk * 0.8).toFixed(3)})`); });
    { const [px, py] = proj(470, 250); ball.setAttribute('cx', px); ball.setAttribute('cy', py - 4); sh.setAttribute('cx', px); sh.setAttribute('cy', py); }
  };
  SBN.finish = finish;
  const frame = now => {
    if (token !== SBN.tok || !document.body.contains(ball)) return;
    const dt = Math.min(64, now - last); last = now;
    if (!SBN.paused) el += dt * SBN.speed;
    if (el >= total) return finish();
    let i = shown < 0 ? 0 : shown; while (i + 1 < plays.length && starts[i + 1] <= el) i++;
    const x = plays[i], ph = (el - starts[i]) / dur(x);
    // a play's result lands at ~85% of its duration; earlier plays skipped by a fast speed are resolved in order
    for (let j = shown + 1; j < i; j++) { resolve(j); shown = j; }
    if (shown < i && ph >= (x.kind === 'tip' ? 0.6 : x.kind === 'to' ? 0.55 : 0.85)) { resolve(i); shown = i; }
    const pIdx = Math.min(per.n - 1, Math.floor(x.t || 0));
    if (pIdx !== curP) { curP = pIdx; setTxt('sbBp', `${per.lab}${pIdx + 1}`); setTxt('sbMp', `${per.lab}${pIdx + 1}`); paintLine(pIdx, false); }
    const nextT = plays[i + 1]?.t ?? per.n, tt = (x.t || 0) + (nextT - (x.t || 0)) * Math.min(1, ph);
    setTxt('sbBc', sbClock(Math.min(per.n - 1e-6, tt), per).split(' ')[1]);
    if (x.kind !== 'tip' && (x.off !== five[x.side] || x.def !== five[x.side === 'a' ? 'h' : 'a'])) {
      if (x.off.some((p, k) => five[x.side][k] !== p)) setFive(x.side, x.off);
      const od = x.side === 'a' ? 'h' : 'a'; if (x.def.some((p, k) => five[od][k] !== p)) setFive(od, x.def);
    }
    // ---- targets ----
    const tgt = {}, O = x.side, D = O === 'a' ? 'h' : 'a', [rx, ry] = rim(O);
    let holder = null, ballAt = null, lift = 0;
    const offIdx = p => five[O].indexOf(p), key = (sd, k) => sd + k;
    if (x.kind === 'tip') {
      const ja = five.a.indexOf(sc.jA), jh = five.h.indexOf(sc.jH);
      for (const sd of ['a', 'h']) for (let k = 0; k < 5; k++) { const ang = (k + (sd === 'h' ? 0.5 : 0)) / 5 * Math.PI * 2; tgt[key(sd, k)] = [470 + (sd === 'a' ? -1 : 1) * (95 + 25 * Math.abs(Math.cos(ang))), 250 + Math.sin(ang) * 120]; }
      if (ja >= 0) tgt['a' + ja] = [452, 250]; if (jh >= 0) tgt['h' + jh] = [488, 250];
      if (ph < 0.55) { ballAt = [470, 250]; lift = Math.sin(Math.min(1, ph / 0.55) * Math.PI) * 70; }
      else { const to = five[x.side].indexOf(x.to); holder = key(x.side, to >= 0 ? to : 0); }
    } else {
      const setup = Math.min(1, ph / 0.3);
      five[O].forEach((p, k) => { const sp = mir(O, SPOTS[k]); const from = mir(O, [470 - 140, SPOTS[k][1]]); tgt[key(O, k)] = [from[0] + (sp[0] - from[0]) * setup, from[1] + (sp[1] - from[1]) * setup]; });
      // shooter: threes from his spot (outside the arc), twos on a drive to the rim
      const shooter = x.kind === 'to' ? x.lost : x.putback ? x.firstMiss : x.shooter, si = offIdx(shooter);
      const three = (x.kind === 'make' && x.pts === 3) || (x.kind === 'miss' && x.three);
      if (x.kind === 'ft') { five[O].forEach((p, k) => { tgt[key(O, k)] = mir(O, k === si ? [700, 250] : [[780, 160], [840, 160], [780, 340], [600, 120], [600, 380]][k]); }); }
      else if (si >= 0 && !three && ph > 0.5) { const sp = mir(O, SPOTS[si]); const u = Math.min(1, (ph - 0.5) / 0.3); tgt[key(O, si)] = [sp[0] + (rx - (O === 'a' ? 60 : -60) - sp[0]) * u, sp[1] + (ry + (si % 2 ? 30 : -30) - sp[1]) * u]; }
      else if (si >= 0 && three && SPOTS[si][0] > 800) tgt[key(O, si)] = mir(O, [SPOTS[si][0] - 4, si === 2 ? 34 : si === 3 ? 466 : SPOTS[si][1]]);
      // defense: each defender sits between his man and the basket (and sprints back on a change of possession)
      five[D].forEach((p, k) => { const m = tgt[key(O, k)] || pos[key(O, k)]; tgt[key(D, k)] = [m[0] + (rx - m[0]) * 0.24, m[1] + (ry - m[1]) * 0.24]; });
      if (x.kind === 'ft') five[D].forEach((p, k) => { tgt[key(D, k)] = mir(O, [[810, 160], [810, 340], [870, 160], [870, 340], [620, 250]][k]); });
      // ball path: handler brings it up, 1-2 passes (the last from the assister), then the shot
      const assister = x.ast ? offIdx(x.ast) : -1, chain = [0];
      if (x.kind !== 'ft') { const mid = (si + 2) % 5; if (mid !== 0 && mid !== si && mid !== assister) chain.push(mid); if (assister >= 0 && assister !== chain[chain.length - 1]) chain.push(assister); if (si >= 0 && si !== chain[chain.length - 1]) chain.push(si); }
      if (x.kind === 'ft') { holder = key(O, Math.max(0, si)); if ((ph > 0.3 && ph < 0.48) || (ph > 0.62 && ph < 0.8)) { const u = ((ph > 0.62 ? ph - 0.62 : ph - 0.3) / 0.18), s0 = pos[holder]; ballAt = [s0[0] + (rx - s0[0]) * u, s0[1] + (ry - s0[1]) * u]; lift = Math.sin(u * Math.PI) * 45; holder = null; } else if (ph >= 0.8 && x.reb) { holder = key(x.reb.side, Math.max(0, five[x.reb.side].indexOf(x.reb.by))); } }
      else if (x.kind === 'to') { const c = Math.min(chain.length - 1, Math.floor(ph / 0.5 * chain.length)); holder = key(O, chain[Math.max(0, c)]); if (ph > 0.5 && x.stl) { const k = five[D].indexOf(x.stl); if (k >= 0) holder = key(D, k); } else if (ph > 0.5) holder = key(D, 0); }
      else {
        const sh0 = 0.72, sh1 = 0.86;
        if (ph < sh0) { const c = Math.min(chain.length - 1, Math.floor(Math.max(0, ph - 0.12) / (sh0 - 0.12) * chain.length)); holder = key(O, chain[c]); }
        else if (ph < sh1) { const u = (ph - sh0) / (sh1 - sh0), s0 = pos[key(O, Math.max(0, si))] || [rx, ry]; ballAt = [s0[0] + (rx - s0[0]) * u, s0[1] + (ry - s0[1]) * u]; lift = Math.sin(u * Math.PI) * (three ? 80 : 45); }
        else if (x.kind === 'make') { ballAt = [rx, ry]; }
        else { const reb = x.oreb && ph < 0.93 ? [O, five[O].indexOf(x.oreb)] : [x.reb.side, five[x.reb.side].indexOf(x.reb.by)]; holder = key(reb[0], Math.max(0, reb[1])); tgt[holder] = [rx + (O === 'a' ? -45 : 45), ry + 25]; }
      }
    }
    // ---- move players (they run toward their spots, with a little sway); far players drawn first ----
    if (stage.clientWidth !== SW || stage.clientHeight !== SH) { SW = stage.clientWidth || 1; SH = stage.clientHeight || 1; spr.setAttribute('viewBox', `0 0 ${SW} ${SH}`); benchDone = false; }
    const t = now / 1000, k = 1 - Math.exp(-dt * SBN.speed / 260), base = SW / 940 * (SW < 560 ? 1.45 : 0.95), order = [];
    for (const id in g) { const e = g[id]; if (!e) continue; const tg = tgt[id] || pos[id], w = id.charCodeAt(1) * 1.7 + (id[0] === 'h' ? 3 : 0);
      const gx = tg[0] + Math.sin(t * 1.3 + w) * 7, gy = tg[1] + Math.cos(t * 1.1 + w) * 6, ox = pos[id][0], oy = pos[id][1];
      pos[id][0] += (gx - ox) * k; pos[id][1] += (gy - oy) * k;
      const sp = Math.hypot(pos[id][0] - ox, pos[id][1] - oy), [px, py, dk] = proj(pos[id][0], pos[id][1]);
      e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk).toFixed(3)})${pos[id][0] < ox - 0.3 ? ' scale(-1 1)' : ''}`);
      const legs = e.firstElementChild.nextElementSibling; legs.setAttribute('transform', sp > 0.25 ? `translate(0 ${(Math.sin(t * 14 + w) * 1.5).toFixed(2)})` : '');
      e.querySelector('.sb-nm').setAttribute('transform', pos[id][0] < ox - 0.3 ? 'scale(-1 1)' : ''); e.querySelector('.sb-jn').setAttribute('transform', pos[id][0] < ox - 0.3 ? 'scale(-1 1)' : '');
      order.push([py, e]); }
    // refs: lead on the baseline, trail behind the play, centre on the far sideline; benches sit along the far sideline
    { const lead = O === 'a' ? [930, 360] : [10, 360], trail = O === 'a' ? [560, 485] : [380, 485], ctr = O === 'a' ? [700, 12] : [240, 12];
      [lead, trail, ctr].forEach((tg, r) => { const id = 'r' + r; pos[id] ||= [470, r === 2 ? 12 : 485]; pos[id][0] += (tg[0] - pos[id][0]) * k * 0.8; pos[id][1] += (tg[1] - pos[id][1]) * k * 0.8;
        const [px, py, dk] = proj(pos[id][0], pos[id][1]), e = refs[r]; if (e) e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk * 0.95).toFixed(3)})`); });
      if (!benchDone) { benchDone = true; bench.forEach(e => { const [px, py, dk] = proj(+e.dataset.bx, -26); e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk * 0.8).toFixed(3)})`); }); } }
    order.sort((x, y) => x[0] - y[0]); const gp = $('sbPlayers'); order.forEach(([, e], i) => { if (gp.children[i] !== e) gp.insertBefore(e, gp.children[i]); });
    // ---- ball: dribbled by the holder, flies on passes and shots ----
    let tx, ty;
    if (ballAt) { tx = ballAt[0]; ty = ballAt[1]; } else if (holder && pos[holder]) { tx = pos[holder][0] + 10; ty = pos[holder][1] + 4; lift = -Math.abs(Math.sin(t * 9)) * 9; } else { tx = bx; ty = by; }
    const kb = ballAt ? 1 : 1 - Math.exp(-dt * SBN.speed / 90); bx += (tx - bx) * kb; by += (ty - by) * kb;
    { const [px, py, dk] = proj(bx, by), sc = base * dk, carried = !ballAt && holder;
      ball.setAttribute('cx', px.toFixed(1)); ball.setAttribute('cy', (py - (carried ? 14 : 4) * sc - lift * sc * 1.1).toFixed(1)); ball.setAttribute('r', (6 * sc).toFixed(1));
      sh.setAttribute('cx', px.toFixed(1)); sh.setAttribute('cy', py.toFixed(1)); sh.setAttribute('rx', (6 * sc).toFixed(1)); sh.setAttribute('ry', (2.5 * sc).toFixed(1)); }
    if (shown === i && !x._popped && (x.kind === 'make' || x.kind === 'ft')) { x._popped = true; pop(rx, ry - 20, `+${x.pts + (x.and1 ? 1 : 0)}`, O === 'a' ? SB_CORAL : SB_TEAL); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* ---------- Jump tips: every NBA game's opening tip at a glance (free: ESPN box scores only) ---------- */
// the 10 starters and each one's chance to score the game's first points, from real data only:
// P(team scores first) from the tip (jump records × how often the tip winner scores first) × the player's share of
// his team's first shots in recent box scores (+1 smoothing). No projections involved.
function sbTipStarters(ev, t) {
  const official = REG.pregame[`NBA:${ev.eventId}`]?.starters || {}, out = {};
  for (const side of ['a', 'h']) {
    const tid = side === 'a' ? ev.awayTeamId : ev.homeTeamId, pTip = side === 'h' ? t.pHome : t.pAway;
    const pTeam = pTip * t.rFirst + (1 - pTip) * (1 - t.rFirst);
    let five = [], conf = Boolean(official[String(tid)]?.length);
    if (conf) five = official[String(tid)].map(id => { const r = REG.players.get(playerKey('NBA', tid, id)); return { id: String(id), name: r?.playerName || '?' }; });
    else try { five = buildSlots('NBA', tid, ev).filter(x => x.player && /^S\d/.test(x.slot)).map(x => ({ id: String(x.player.playerId), name: x.player.playerName })); } catch {}
    const FS = firstShotStats(tid), ids = new Set(five.map(x => x.id));
    const bench = Object.entries(FS.cnt).filter(([id]) => !ids.has(id)).reduce((a, [, v]) => a + v, 0);
    const Wd = five.reduce((a, x) => a + (FS.cnt[x.id] || 0) + 1, 0) + bench + 0.5;
    out[side] = { pTeam, conf, n: FS.n, five: five.map(x => ({ ...x, shots: FS.cnt[x.id] || 0, made: FS.made[x.id] || 0, p: pTeam * 0.97 * ((FS.cnt[x.id] || 0) + 1) / Wd })).sort((a, b) => b.p - a.p) };
  }
  return out;
}
const sbEtDay = d => new Date(d).toLocaleDateString('en-US', { timeZone: 'America/New_York' });
function sbTipCard(ev, TS = tipStats(), asBtn = true) {
  const tag = asBtn ? 'button' : 'div';
  const rec = j => j ? `<b>${esc(j.name)}</b><span class="mono muted"> ${j.w}-${j.n - j.w}</span>` : '<span class="muted">unknown</span>';
    const t = tipFor(ev, TS), pf = Math.max(t.pHome, t.pAway), homeFav = t.pHome >= t.pAway, fav = homeFav ? ev.homeAbbr : ev.awayAbbr;
    const sf = pf * t.rFirst + (1 - pf) * (1 - t.rFirst);
    const posted = Object.keys(REG.pregame[`NBA:${ev.eventId}`]?.starters || {}).length > 0;
    const when = ev.state === 'pre' ? new Date(ev.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : esc(ev.statusText || 'Live');
    return `<${tag} class="sb-tip ${asBtn && ev.eventId === SB.eid ? 'on' : ''} ${asBtn ? '' : 'flat'}" ${asBtn ? `type="button" data-sbev="${esc(ev.eventId)}"` : ''}>
      <div class="sb-tiph"><b>${esc(ev.awayAbbr)} @ ${esc(ev.homeAbbr)}</b><span>${when}${posted ? ' · ✅ starters' : ''}</span></div>
      <div class="sb-tipj"><div style="color:${SB_CORAL}">${esc(ev.awayAbbr)}</div><div>${rec(t.away)}</div><div class="mono" style="color:${SB_CORAL}">${pct(t.pAway, 0)}</div></div>
      <div class="sb-tipbar"><i style="width:${(t.pAway * 100).toFixed(1)}%;background:${SB_CORAL}"></i><i style="width:${(t.pHome * 100).toFixed(1)}%;background:${SB_TEAL}"></i></div>
      <div class="sb-tipj"><div style="color:${SB_TEAL}">${esc(ev.homeAbbr)}</div><div>${rec(t.home)}</div><div class="mono" style="color:${SB_TEAL}">${pct(t.pHome, 0)}</div></div>
      <div class="sb-tipf">Wins the tip: <b style="color:${homeFav ? SB_TEAL : SB_CORAL}">${esc(fav)} ${pct(pf, 0)}</b> · Scores first: <b>${esc(fav)} ${pct(sf, 0)}</b></div>
      ${(() => { const S = sbTipStarters(ev, t), all = [...S.a.five.map(x => ({ ...x, sd: 'a' })), ...S.h.five.map(x => ({ ...x, sd: 'h' }))].sort((x, y) => y.p - x.p), top = all[0];
        if (!all.length) return '';
        const col = (sd, abbr, c) => `<div class="sb-st"><div class="sb-sth" style="color:${c}">${esc(abbr)} starters${S[sd].conf ? ' ✅' : ''}</div>${S[sd].five.map(x => `<div class="sb-str ${x === top || (top && x.id === top.id) ? 'top' : ''}"><span>${esc(x.name)}</span><span class="mono muted" title="took his team's first shot / made his team's first basket, last ${S[sd].n} games">${x.shots}/${S[sd].n}</span><b class="mono">${pct(x.p, 0)}</b></div>`).join('')}</div>`;
        return `<div class="sb-sts">${col('a', ev.awayAbbr, SB_CORAL)}${col('h', ev.homeAbbr, SB_TEAL)}</div>
          ${top ? `<div class="sb-tipf">Most likely first scorer: <b style="color:${top.sd === 'h' ? SB_TEAL : SB_CORAL}">${esc(top.name)} ${pct(top.p, 1)}</b></div>` : ''}`; })()}
    </${tag}>`;
}
function sbTipGames() {
  // NBA: tonight (the first ET day that still has games). NFL: this week's games (next 7 days from the first one)
  let evs = sbEvents().filter(e => e.state !== 'post').sort((a, b) => new Date(a.start) - new Date(b.start));
  if (!evs.length) return evs;
  if (APP.sport === 'NFL') { const t0 = new Date(evs[0].start).getTime(); return evs.filter(e => new Date(e.start).getTime() - t0 < 6.5 * 864e5); }
  const d0 = sbEtDay(evs[0].start); return evs.filter(e => sbEtDay(e.start) === d0);
}
function sbTipsHtml() {
  let evs = sbTipGames();
  if (APP.sport === 'NFL') {
    if (!evs.length) return '<div class="xs muted">No NFL games left this week.</div>';
    if (!sbNflHasData()) return `<div class="xs muted">${SB.tipLoading ? '⏳ Loading recent touchdowns from ESPN box scores…' : 'No touchdown history loaded yet.'}</div>`;
    return `<div class="sb-tips">${evs.map(ev => sbNflTdCard(ev, true)).join('')}</div><div class="xs muted">Real data only, from recent ESPN box scores: how often each team scored the game's first TD, and each skill player's TDs · times he scored his team's first TD. Player % = his team's chance to score the first TD × his share of the team's recent touchdowns. The coin toss is 50/50. Tap a game to open its breakdown.</div>`;
  }
  if (!evs.length) return '<div class="xs muted">No NBA games left on the slate.</div>';
  const TS = tipStats();
  if (!TS.games) return `<div class="xs muted">${SB.tipLoading ? '⏳ Loading recent jump balls from ESPN box scores…' : 'No jump-ball history loaded yet.'}</div>`;
  const rec = j => j ? `<b>${esc(j.name)}</b><span class="mono muted"> ${j.w}-${j.n - j.w}</span>` : '<span class="muted">unknown</span>';
  const cards = evs.map(ev => sbTipCard(ev, TS, true)).join('');
  return `<div class="sb-tips">${cards}</div><div class="xs muted">Real data only, from ${TS.games} recent NBA box scores: each team's jumper is whoever usually takes their opening tip (tonight's starters once posted), with his tip record (W-L). The tip winner scores first about ${pct(TS.rFirst, 0)} of the time. Each starter's % = his team's chance to score first × how often he took his team's first shot recently (the x/y column). ✅ = official starters posted; otherwise the projected five. Tap a game to open its breakdown.</div>`;
}
async function sbToggleTips() {
  const el = $('sbTips'), btn = $('sbTipsBtn'); if (!el) return;
  SB.tipsOpen = !SB.tipsOpen; el.classList.toggle('hidden', !SB.tipsOpen); btn?.classList.toggle('on', SB.tipsOpen);
  if (!SB.tipsOpen) return;
  el.innerHTML = sbTipsHtml();
  if ((APP.sport === 'NFL' ? sbNflHasData() && Object.values(boxCache()).filter(b => b.td).length >= 20 : tipStats().games >= 20) || SB.tipLoading) return;
  // not enough jump-ball history in this browser yet: pull recent NBA box scores from ESPN (free, no odds credits)
  SB.tipLoading = true; el.innerHTML = sbTipsHtml();
  try {
    const evs = sbTipGames(), sp = APP.sport;
    if (evs.some(e => !teamGames(sp, e.homeTeamId).length)) { await seasonResultEvents(sp); TEAM_GAMES.memo?.clear?.(); }
    await ensureBoxes(evs, 6);
  } catch {} finally { SB.tipLoading = false; if (SB.tipsOpen && $('sbTips')) $('sbTips').innerHTML = sbTipsHtml(); }
}

/* ---------- NFL: first touchdown (real data only) — the football version of the jump tip ----------
   From recent ESPN box scores (free): how often each team scored the game's first TD, and who scored each team's first
   TD / how many TDs each skill player has. No projections and no betting lines. */
function sbNflTdStats(sport, teamId) {
  const c = boxCache(), tid = String(teamId), out = { n: 0, first: 0, ftd: {}, tds: {}, teamTds: 0 };
  for (const [k, b] of Object.entries(c)) {
    if (!k.startsWith(sport + ':') || !b.td || !(b.teams || []).some(t => t.id === tid)) continue;
    out.n++;
    if (b.td.first && b.td.first.t === tid) out.first++;
    const f = b.td.tf?.[tid]; if (f?.id) out.ftd[f.id] = (out.ftd[f.id] || 0) + 1;
    for (const r of b.pl || []) if (String(r[2]) === tid || r[2] === (b.teams.find(t => t.id === tid)?.abbr)) { const td = (+r[11] || 0) + (+r[14] || 0); if (td) { out.tds[String(r[0])] = (out.tds[String(r[0])] || 0) + td; out.teamTds += td; } }
  }
  return out;
}
function sbNflFirstTd(ev) {
  const sp = ev.sport, A = sbNflTdStats(sp, ev.awayTeamId), H = sbNflTdStats(sp, ev.homeTeamId);
  const ra = (A.first + 1) / (A.n + 2), rh = (H.first + 1) / (H.n + 2);       // shrunk rates of scoring a game's first TD
  const pAway = ra * (1 - rh) / (ra * (1 - rh) + rh * (1 - ra) || 1);
  const side = (S, tid, pTeam) => {
    let slots = []; try { slots = buildSlots(sp, tid, ev).filter(x => x.player && /^(QB|RB1|RB2|WR1|WR2|WR3|TE1)$/.test(x.slot)); } catch {}
    const W = S.teamTds + 0.3 * slots.length + 1.5;          // +1.5 = defence / special teams / everyone else
    return slots.map(x => { const id = String(x.player.playerId), tds = S.tds[id] || 0, f = S.ftd[id] || 0;
      return { id, name: x.player.playerName, pos: x.slot.replace(/\d$/, ''), tds, ftd: f, p: pTeam * 0.96 * (tds + 0.3) / W }; }).sort((a, b) => b.p - a.p);
  };
  return { n: Math.min(A.n, H.n) || Math.max(A.n, H.n), nA: A.n, nH: H.n, pAway, pHome: 1 - pAway, a: side(A, ev.awayTeamId, pAway), h: side(H, ev.homeTeamId, 1 - pAway) };
}
function sbNflTdCard(ev, asBtn = true) {
  const F = sbNflFirstTd(ev), tag = asBtn ? 'button' : 'div', homeFav = F.pHome >= F.pAway, fav = homeFav ? ev.homeAbbr : ev.awayAbbr;
  const all = [...F.a.map(x => ({ ...x, sd: 'a' })), ...F.h.map(x => ({ ...x, sd: 'h' }))].sort((x, y) => y.p - x.p), top = all[0];
  const when = ev.state === 'pre' ? new Date(ev.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : esc(ev.statusText || 'Live');
  const col = (list, sd, abbr, c, n) => `<div class="sb-st"><div class="sb-sth" style="color:${c}">${esc(abbr)} skill players</div>${list.map(x => `<div class="sb-str sb-strf ${top && x.id === top.id ? 'top' : ''}"><span>${esc(x.name)} <i class="muted">${x.pos}</i></span><span class="mono muted" title="TDs / times he scored his team's first TD, last ${n} games">${x.tds} · ${x.ftd}/${n}</span><b class="mono">${pct(x.p, 0)}</b></div>`).join('')}</div>`;
  return `<${tag} class="sb-tip ${asBtn && ev.eventId === SB.eid ? 'on' : ''} ${asBtn ? '' : 'flat'}" ${asBtn ? `type="button" data-sbev="${esc(ev.eventId)}"` : ''}>
    <div class="sb-tiph"><b>${esc(ev.awayAbbr)} @ ${esc(ev.homeAbbr)}</b><span>${when}</span></div>
    <div class="sb-tipj"><div style="color:${SB_CORAL}">${esc(ev.awayAbbr)}</div><div class="muted">scored the game's first TD</div><div class="mono" style="color:${SB_CORAL}">${pct(F.pAway, 0)}</div></div>
    <div class="sb-tipbar"><i style="width:${(F.pAway * 100).toFixed(1)}%;background:${SB_CORAL}"></i><i style="width:${(F.pHome * 100).toFixed(1)}%;background:${SB_TEAL}"></i></div>
    <div class="sb-tipj"><div style="color:${SB_TEAL}">${esc(ev.homeAbbr)}</div><div class="muted">scored the game's first TD</div><div class="mono" style="color:${SB_TEAL}">${pct(F.pHome, 0)}</div></div>
    <div class="sb-tipf">Coin toss: 50/50 · First TD: <b style="color:${homeFav ? SB_TEAL : SB_CORAL}">${esc(fav)} ${pct(Math.max(F.pHome, F.pAway), 0)}</b> <span class="muted">(last ${F.nA} / ${F.nH} games)</span></div>
    ${all.length ? `<div class="sb-sts">${col(F.a, 'a', ev.awayAbbr, SB_CORAL, F.nA)}${col(F.h, 'h', ev.homeAbbr, SB_TEAL, F.nH)}</div>
      ${top ? `<div class="sb-tipf">Most likely first TD scorer: <b style="color:${top.sd === 'h' ? SB_TEAL : SB_CORAL}">${esc(top.name)} ${pct(top.p, 1)}</b></div>` : ''}` : ''}
  </${tag}>`;
}
const sbNflHasData = () => Object.entries(boxCache()).some(([k, b]) => (k.startsWith('NFL:') || k.startsWith('CFB:')) && b.td);

/* ---------- NFL: who scores the first touchdown, counted over every sim ----------
   Each sim's final score is split into drives exactly the way the sample game does it (scoring units, punts/turnovers,
   alternating possessions after a 50/50 coin toss); the first touchdown drive's scorer is drawn by the players'
   anytime-TD odds. Counting that over all sims gives each player's first-TD share. */
function sbNflFirstTdAll(ev, s, T) {
  if (SB.ftdAll?.key === SB.key) return SB.ftdAll;
  const cand = side => [T[side].qb, ...T[side].rush, ...T[side].tgt].filter((p, i, a) => a.indexOf(p) === i);
  const C = { a: cand('a'), h: cand('h') }, W = { a: C.a.map(p => p.td + 0.01), h: C.h.map(p => p.td + 0.01) };
  const WT = { a: W.a.reduce((x, y) => x + y, 0), h: W.h.reduce((x, y) => x + y, 0) };
  const cnt = new Map(), team = { a: 0, h: 0 }; let none = 0;
  for (let i = 0; i < s.n; i++) {
    const rng = mulberry32((hashStr(ev.eventId) + i * 7919) >>> 0), A = s.simA[i], H = s.simH[i];
    // where each team's first TD drive falls in its own drive list (scoring drives and empty drives interleaved evenly)
    const firstIdx = pts => {
      const u = sbSplitUnits('NFL', pts, rng), sc = u.filter(x => x !== 2 && x !== 1), nTd = sc.filter(x => x >= 6).length;
      if (!nTd) return Infinity;
      const D = Math.max(11, sc.length + 4), keys = [];
      for (let k = 0; k < sc.length; k++) keys.push([(k + rng()) / sc.length, true]);
      for (let k = 0; k < D - sc.length; k++) keys.push([(k + rng()) / (D - sc.length), false]);
      keys.sort((x, y) => x[0] - y[0]);
      // the scoring drives are in random order, so each one is a TD with probability nTd / sc.length
      let pos = 0; for (const [, isScore] of keys) { if (isScore && rng() < nTd / sc.length) return pos; pos++; }
      return keys.length;
    };
    const fa = firstIdx(A), fh = firstIdx(H), recv = rng() < 0.5 ? 'a' : 'h';
    if (fa === Infinity && fh === Infinity) { none++; continue; }
    const ord = sd => (sd === 'a' ? fa : fh) * 2 + (sd === recv ? 0 : 1), side = ord('a') < ord('h') ? 'a' : 'h';
    team[side]++;
    let r = rng() * WT[side], k = 0; for (; k < W[side].length - 1; k++) { r -= W[side][k]; if (r <= 0) break; }
    const p = C[side][k], key = side + '|' + p.id; cnt.set(key, (cnt.get(key) || 0) + 1);
  }
  const rows = [...cnt.entries()].map(([k, n]) => { const [side, id] = k.split('|'); return { side, p: C[side].find(x => x.id === id), n }; }).sort((x, y) => y.n - x.n);
  SB.ftdAll = { key: SB.key, rows, team, none, n: s.n };
  return SB.ftdAll;
}
function sbFtdAllHtml(ev, s) {
  let T = null; try { T = sbNflTeams(ev, s); } catch {}
  if (!T) return '<div class="xs muted">Player projections aren\'t ready for this game yet.</div>';
  const R = sbNflFirstTdAll(ev, s, T), n = R.n, ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  const V = STORE.sbTdBook?.[`${ev.sport}:${ev.eventId}`] || null, vAny = k => V?.any?.[k], vFirst = k => V?.first?.[k];
  const am = o => o == null ? '—' : o > 0 ? `+${o}` : String(o);
  const edge = (m, v) => v == null ? '<span class="muted">—</span>' : `<b style="color:${Math.abs(m - v) < 0.01 ? 'var(--muted)' : m > v ? '#4ade80' : '#fb7185'}">${m >= v ? '+' : '−'}${(Math.abs(m - v) * 100).toFixed(1)}%</b>`;
  const rowsBy = new Map((s.players || []).filter(r => r.team === ev.awayAbbr || r.team === ev.homeAbbr).map(r => [`${r.playerId}|${r.market}`, r]));
  const yardsOf = x => { const mk = /QB/.test(x.p.slot) ? 'pass_yds' : /RB/.test(x.p.slot) ? 'rush_yds' : 'rec_yds'; return rowsBy.get(`${x.p.id}|${mk}`) || rowsBy.get(`${x.p.id}|rec_yds`) || rowsBy.get(`${x.p.id}|rush_yds`) || null; };
  const all = R.rows.slice(), seen = new Set(all.map(x => x.side + '|' + x.p.id));
  for (const sd of ['a', 'h']) for (const p of T[sd].all) if (!seen.has(sd + '|' + p.id)) all.push({ side: sd, p, n: 0 });   // players who never scored first still get a row
  const top = all.slice(0, SB.ftdAllN || 12), rest = R.rows.slice(Math.min(top.length, R.rows.length)).reduce((acc, x) => acc + x.n, 0);
  const row = x => {
    const k = normName(x.p.name), pf = x.n / n, va = vAny(k), vf = vFirst(k), any = rowsBy.get(`${x.p.id}|anytime_td`)?.prob ?? x.p.td, y = yardsOf(x);
    let yCells = '<td class="muted">—</td><td></td><td></td><td></td>';
    if (y) { const bk = STORE.propBook[y.id], hasV = bk?.line != null, line = hasV ? bk.line : (y.fair ?? Math.round(y.mean) - 0.5), pr = probAtLine(y, line), d = (pr.over + pr.under) || 1, mo = pr.over / d;
      yCells = `<td class="mono">${y.mean.toFixed(1)} <span class="muted">${y.market === 'pass_yds' ? 'pass' : y.market === 'rush_yds' ? 'rush' : 'rec'}</span></td><td class="mono">${line}${hasV ? ' <span class="sb-vtag">VEGAS</span>' : ' <span class="muted">model</span>'}</td><td class="mono ${mo >= 0.5 ? 'g' : ''}">${pct(mo, 0)}</td><td class="mono ${mo < 0.5 ? 'g' : ''}">${pct(1 - mo, 0)}</td>`; }
    return `<tr><td><span style="color:${x.side === 'a' ? SB_CORAL : SB_TEAL}">${esc(ab(x.side))}</span> ${esc(x.p.name)} <span class="muted">${esc((x.p.slot || '').replace(/\d$/, ''))}</span></td>
      <td class="mono">${x.n.toLocaleString()}</td><td class="mono b">${pct(pf, 1)}</td><td class="mono muted">${pf > 0 ? am(toAmerican(pf)) : '—'}</td><td class="mono">${vf ? `${am(vf.best.price)} <span class="muted">${pct(vf.fair, 1)}</span>` : '<span class="muted">—</span>'}</td><td>${edge(pf, vf?.fair)}</td>
      <td class="mono b sb-sep">${pct(any, 0)}</td><td class="mono">${va ? `${am(va.best.price)} <span class="muted">${pct(va.fair, 0)}${va.oneSided ? '*' : ''}</span>` : '<span class="muted">—</span>'}</td><td>${edge(any, va?.fair)}</td>
      <td class="sb-sep"></td>${yCells}</tr>`;
  };
  const loaded = V ? Math.round((Date.now() - V.t) / 60000) : null;
  return `<div class="sb-ftteam"><span><b style="color:${SB_CORAL}">${esc(ev.awayAbbr)}</b> scored the first TD in <b class="mono">${R.team.a.toLocaleString()}</b> sims (${pct(R.team.a / n, 1)})</span><span><b style="color:${SB_TEAL}">${esc(ev.homeAbbr)}</b> in <b class="mono">${R.team.h.toLocaleString()}</b> (${pct(R.team.h / n, 1)})</span>${R.none ? `<span class="muted">no TD: ${R.none.toLocaleString()} (${pct(R.none / n, 1)})</span>` : ''}</div>
    ${OL_SPORTS[ev.sport] && ev.state !== 'post' ? `<div class="sb-ldp"><button type="button" class="sb-loadbtn ${loaded !== null && loaded < 60 ? 'ok' : ''}" data-sbload="1">${loaded !== null && loaded < 60 ? `✓ Vegas TD odds loaded · ${Math.max(1, 60 - loaded)} min left` : '⬇ Load Vegas TD &amp; prop lines'}</button><span class="xs muted">${V ? `First TD and anytime TD odds from ${loaded} min ago (best price shown, % = no-vig).` : 'Loads this game\'s Vegas first TD, anytime TD and yardage lines in one tap (the same button as below; kept for 1 hour).'}</span></div>` : ''}
    <div class="sb-tbl"><table class="xs sb-ftd"><thead>
      <tr class="sb-grp"><th></th><th colspan="5">First TD scorer</th><th colspan="3" class="sb-sep">Anytime TD</th><th class="sb-sep"></th><th colspan="4">Yards prop</th></tr>
      <tr><th>Player</th><th>Sims</th><th>Model</th><th title="the model's fair odds">Fair</th><th title="best Vegas price and no-vig %">Vegas</th><th>Model vs Vegas</th><th class="sb-sep">Model</th><th>Vegas</th><th>Model vs Vegas</th><th class="sb-sep"></th><th>Proj</th><th>Line</th><th>Over</th><th>Under</th></tr></thead>
      <tbody>${top.map(row).join('')}
      ${rest ? `<tr class="muted"><td>Everyone else</td><td class="mono">${rest.toLocaleString()}</td><td class="mono">${pct(rest / n, 1)}</td><td colspan="11"></td></tr>` : ''}
      ${R.none ? `<tr class="muted"><td>No touchdown in the game</td><td class="mono">${R.none.toLocaleString()}</td><td class="mono">${pct(R.none / n, 1)}</td><td colspan="11"></td></tr>` : ''}</tbody></table></div>
    ${all.length > top.length ? `<button type="button" class="btn-soft xs" id="sbFtdMore">Show all ${all.length} players</button>` : ''}
    <div class="xs muted">First TD "Model" = share of the ${n.toLocaleString()} sims in which he scored the game's first touchdown; "Fair" = those odds with no vig. Anytime TD "Model" = the model's chance he scores at any point. Vegas = best price across books with its no-vig %${V && Object.values(V.any || {}).some(a => a.oneSided) ? ' (* only "Yes" offered, so ~7% vig removed)' : ''}. Yards prop = his main yardage market: model projection, the line (Vegas once loaded, otherwise the model's), and the model's over/under %. Green = model higher than Vegas.</div>`;
}
/* ---------- NFL sample game: drive-by-drive play-by-play from the model's player projections ----------
   The final score is one of the sims. It is split into scoring drives (TD + PAT / missed PAT / two-point try, field
   goals, safeties) and the rest of the possessions become punts, turnovers and turnovers on downs. Carries, targets,
   completions and touchdowns go to real players by their projections (rush attempts, receptions, anytime-TD odds). */
const SBF = { speed: 2, paused: false, tok: 0 };
function sbNflTeams(ev, s) {
  const rows = s.players || [], out = {};
  for (const side of ['a', 'h']) {
    const abbr = side === 'a' ? ev.awayAbbr : ev.homeAbbr, tid = side === 'a' ? ev.awayTeamId : ev.homeTeamId, by = new Map();
    for (const r of rows) {
      if (r.team !== abbr) continue;
      const p = by.get(r.playerId) || { id: String(r.playerId), name: r.name, slot: r.slot || '', att: 0, cmp: 0, pyd: 0, car: 0, ryd: 0, rec: 0, cyd: 0, td: 0.05 };
      const v = r.binary ? r.prob : r.mean;
      ({ pass_att: () => p.att = v, pass_cmp: () => p.cmp = v, pass_yds: () => p.pyd = v, rush_att: () => p.car = v, rush_yds: () => { p.ryd = v; if (!p.car) p.car = v / 4.4; }, rec: () => p.rec = v, rec_yds: () => p.cyd = v, anytime_td: () => p.td = v }[r.market] || (() => {}))();
      if (!p.slot && r.slot) p.slot = r.slot; by.set(r.playerId, p);
    }
    let list = [...by.values()];
    if (!list.some(p => p.slot === 'QB')) {          // no projections yet: the depth chart, or generic positions
      let sl = []; try { sl = buildSlots(ev.sport, tid, ev).filter(x => x.player); } catch {}
      const base = { QB: { att: 33, cmp: 21, car: 3, td: 0.12 }, RB1: { car: 15, rec: 3, td: 0.4 }, RB2: { car: 6, rec: 1.5, td: 0.15 }, WR1: { rec: 5.5, td: 0.35 }, WR2: { rec: 4, td: 0.25 }, WR3: { rec: 2.8, td: 0.15 }, TE1: { rec: 3.5, td: 0.22 } };
      list = Object.entries(base).map(([slot, b]) => { const x = sl.find(y => y.slot === slot); return { id: x ? String(x.player.playerId) : `${abbr}-${slot}`, name: x ? x.player.playerName : `${abbr} ${slot}`, slot, att: 0, cmp: 0, pyd: 0, car: 0, ryd: 0, rec: 0, cyd: 0, td: 0.05, ...b }; });
    }
    for (const p of list) { const reg = REG.players.get(playerKey(ev.sport, tid, p.id)); p.jersey = reg?.jersey || ''; const w = p.name.split(' ').filter(x => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(x)); p.short = w[w.length - 1] || p.name; }
    const qb = list.filter(p => p.slot === 'QB').sort((a, b) => b.att - a.att)[0] || list[0];
    const rush = list.filter(p => p.car > 0.3 || /^RB/.test(p.slot)).sort((a, b) => b.car - a.car).slice(0, 4);
    const tgt = list.filter(p => p.rec > 0.3 && p !== qb).sort((a, b) => b.rec - a.rec).slice(0, 6);
    if (!qb || !rush.length || !tgt.length) return null;
    out[side] = { abbr, qb, rush, tgt, all: [qb, ...new Set([...rush, ...tgt].filter(p => p !== qb))], passRate: clamp((qb.att || 33) / ((qb.att || 33) + rush.reduce((a, p) => a + p.car, 0) + 1), 0.45, 0.68) };
  }
  return out;
}
function sbNflScript(ev, A, H, seed, T) {
  const rng = mulberry32(seed), per = SB_PERIODS(ev.sport), gauss = () => { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const pickW = (arr, w) => { const ws = arr.map(w), tot = ws.reduce((x, y) => x + y, 0); let r = rng() * tot; for (let i = 0; i < arr.length; i++) { r -= ws[i]; if (r <= 0) return arr[i]; } return arr[arr.length - 1]; };
  // 1. scoring units → drive outcomes per team (safeties happen on the other team's drive)
  const units = { a: sbSplitUnits('NFL', A, rng), h: sbSplitUnits('NFL', H, rng) }, outs = { a: [], h: [] }, safetyOn = { a: 0, h: 0 };
  for (const sd of ['a', 'h']) for (const u of units[sd]) {
    if (u === 7) outs[sd].push({ kind: 'td', pat: 'xp' }); else if (u === 6) outs[sd].push({ kind: 'td', pat: 'miss' }); else if (u === 8) outs[sd].push({ kind: 'td', pat: '2pt' });
    else if (u === 3) outs[sd].push({ kind: 'fg' }); else if (u === 2) safetyOn[sd === 'a' ? 'h' : 'a']++; else if (u === 1) outs[sd].push({ kind: 'one' });   // only a 1-point score left (a conversion safety): rare, but keeps the sim score exact
  }
  let D = Math.max(11, outs.a.length + safetyOn.a + 4, outs.h.length + safetyOn.h + 4);
  const fill = sd => {
    const empty = []; for (let i = 0; i < D - outs[sd].length; i++) { const r = rng(); empty.push(i < safetyOn[sd] ? { kind: 'safety' } : r < 0.7 ? { kind: 'punt' } : r < 0.8 ? { kind: 'int' } : r < 0.88 ? { kind: 'fum' } : { kind: 'downs' }); }
    const sc = outs[sd]; for (let i = sc.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [sc[i], sc[j]] = [sc[j], sc[i]]; }
    for (let i = empty.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [empty[i], empty[j]] = [empty[j], empty[i]]; }
    return [...sc.map((x, i) => [(i + rng()) / sc.length, x]), ...empty.map((x, i) => [(i + rng()) / empty.length, x])].sort((x, y) => x[0] - y[0]).map(x => x[1]);
  };
  const dA = fill('a'), dH = fill('h');
  // 2. coin toss: the winner defers, so the other team receives the opening kickoff
  const tossW = rng() < 0.5 ? 'a' : 'h', recv = tossW === 'a' ? 'h' : 'a';
  const order = []; for (let i = 0; i < D; i++) { order.push([recv, (recv === 'a' ? dA : dH)[i]]); order.push([recv === 'a' ? 'h' : 'a', (recv === 'a' ? dH : dA)[i]]); }
  // 3. play-by-play for every drive
  const plays = [{ kind: 'toss', side: tossW, recv, t: 0 }], box = {};
  const N = order.length; let start = 25;
  const runner = sd => pickW(T[sd].rush.concat(T[sd].qb.car > 1 ? [T[sd].qb] : []), p => p.car + 0.2);
  const target = sd => pickW(T[sd].tgt, p => p.rec + 0.2);
  order.forEach(([sd, o], di) => {
    const t0 = di / N * per.n, t1 = (di + 1) / N * per.n, opp = sd === 'a' ? 'h' : 'a', drive = [];
    let y = clamp(start, 5, 80);
    const push = (p, extra = {}) => drive.push({ side: sd, y0: y, ...p, ...extra });
    // the scorer is decided first so touchdowns go to players by their anytime-TD odds
    const scorer = o.kind === 'td' ? pickW([T[sd].qb, ...T[sd].rush, ...T[sd].tgt].filter((p, i, a) => a.indexOf(p) === i), p => p.td + 0.01) : null;
    const goal = o.kind === 'td' ? 100 : o.kind === 'fg' ? 62 + Math.floor(rng() * 20) : 0;
    const nPlays = o.kind === 'td' || o.kind === 'fg' ? 4 + Math.floor(rng() * 6) : 2 + Math.floor(rng() * 4);
    for (let k = 0; k < nPlays; k++) {
      const last = k === nPlays - 1, pass = rng() < T[sd].passRate;
      if (o.kind === 'td' && last) break;
      let gain;
      if ((o.kind === 'td' || o.kind === 'fg') && !last) gain = Math.max(1, Math.round((goal - y) / (nPlays - k) + gauss() * 4));
      else gain = Math.round(pass ? (rng() < 0.62 ? 8 + gauss() * 6 : 0) : 3.5 + gauss() * 3.5);
      gain = clamp(gain, -5, Math.max(0, (o.kind === 'td' ? 99 : 94) - y));
      if (o.kind === 'safety' && last) { push({ kind: 'safetyplay', who: T[sd].qb, gain: -y - 1 }); y = 0; break; }
      if (o.kind === 'int' && last) { const to = target(sd); push({ kind: 'int', qb: T[sd].qb, to }); break; }
      if (o.kind === 'fum' && last) { push({ kind: 'fum', who: runner(sd) }); break; }
      if (pass) { const to = target(sd), comp = gain > 0; push({ kind: 'pass', qb: T[sd].qb, to, comp, gain: comp ? gain : 0 }); if (comp) y += gain; }
      else { const who = runner(sd); push({ kind: 'run', who, gain }); y += gain; }
      if (o.kind === 'fg' && y >= goal) break;
    }
    // a field-goal drive must actually reach field-goal range (it used to stall and "kick" 70+ yards)
    if (o.kind === 'fg' && y < goal - 3) { const g2 = goal - y;
      if (rng() < T[sd].passRate) { const to = target(sd); push({ kind: 'pass', qb: T[sd].qb, to, comp: true, gain: g2 }); } else push({ kind: 'run', who: runner(sd), gain: g2 });
      y += g2; }
    if (o.kind === 'td') {
      const g = 100 - y, isQb = scorer === T[sd].qb, viaPass = !isQb && (scorer.rec > scorer.car || !T[sd].rush.includes(scorer));
      if (viaPass) push({ kind: 'pass', qb: T[sd].qb, to: scorer, comp: true, gain: g, td: true }); else push({ kind: 'run', who: scorer, gain: g, td: true });
      y = 100;
      if (o.pat === 'xp') push({ kind: 'xp', good: true }); else if (o.pat === 'miss') push({ kind: 'xp', good: false });
      else { const to = target(sd); push({ kind: 'two', qb: T[sd].qb, to }); }
      start = 25;
    } else if (o.kind === 'fg') { push({ kind: 'fg', dist: 100 - y + 17 }); start = 25; }
    else if (o.kind === 'punt') { const dist = clamp(Math.round(45 + gauss() * 6), 30, 62); push({ kind: 'punt', dist }); start = clamp(100 - (y + dist), 5, 40); }
    else if (o.kind === 'int' || o.kind === 'fum') start = clamp(100 - y + Math.round(gauss() * 8), 10, 70);
    else if (o.kind === 'downs') { push({ kind: 'downs' }); start = clamp(100 - y, 10, 70); }
    else if (o.kind === 'safety') { push({ kind: 'safetypts', side: opp, def: true }); start = 35; }
    else if (o.kind === 'one') { push({ kind: 'onept' }); start = 25; }
    drive.forEach((p, k) => { p.t = Math.min(per.n - 1e-6, t0 + (t1 - t0) * (k + 0.5) / drive.length); p.di = di; plays.push(p); });
  });
  // points by quarter / first TD / first score
  const line = { a: Array(per.n).fill(0), h: Array(per.n).fill(0) }, pts = p => p.td ? 6 : p.kind === 'xp' ? (p.good ? 1 : 0) : p.kind === 'two' ? 2 : p.kind === 'fg' ? 3 : p.kind === 'safetypts' ? 2 : p.kind === 'onept' ? 1 : 0;
  for (const p of plays) { const v = pts(p); if (v) { const sd = p.kind === 'safetypts' ? p.side : p.side; line[sd][Math.floor(p.t)] += v; } p.pts = v; }
  const firstTd = plays.find(p => p.td), firstScore = plays.find(p => p.pts);
  return { plays, line, per, tossW, recv, firstTd, firstScore };
}
const sbYds = n => `${n} yd${Math.abs(n) === 1 ? '' : 's'}`;
function sbNflText(p, ev) {
  const ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr, nm = x => esc(x?.short || '?');
  switch (p.kind) {
    case 'toss': return `Coin toss: <b>${esc(ab(p.side))}</b> wins and defers · ${esc(ab(p.recv))} receives`;
    case 'pass': return p.comp ? `${nm(p.qb)} pass to <b>${nm(p.to)}</b> for ${sbYds(p.gain)}${p.td ? ' · <b>TOUCHDOWN</b>' : ''}` : `${nm(p.qb)} incomplete to ${nm(p.to)}`;
    case 'run': return `<b>${nm(p.who)}</b> run for ${sbYds(p.gain)}${p.td ? ' · <b>TOUCHDOWN</b>' : ''}`;
    case 'xp': return p.good ? 'Extra point is good' : 'Extra point no good';
    case 'two': return `Two-point try: ${nm(p.qb)} to <b>${nm(p.to)}</b>, good`;
    case 'fg': return `<b>${esc(ab(p.side))} field goal</b> from ${sbYds(p.dist)} is good`;
    case 'punt': return `${esc(ab(p.side))} punts ${sbYds(p.dist)}`;
    case 'int': return `${nm(p.qb)} pass <b>intercepted</b> (intended for ${nm(p.to)})`;
    case 'fum': return `${nm(p.who)} <b>fumbles</b>, recovered by the defense`;
    case 'downs': return `Turnover on downs`;
    case 'safetyplay': return `${nm(p.who)} tackled in the end zone`;
    case 'onept': return `<b>1-point safety</b> on a conversion try · ${esc(ab(p.side))}`;
    case 'safetypts': return `<b>SAFETY</b> · 2 points ${esc(ab(p.side))}`;
  }
  return '';
}
function sbNflCredit(box, p) {
  const B = id => box[id] || (box[id] = { c: 0, a: 0, py: 0, ptd: 0, int: 0, car: 0, ry: 0, rtd: 0, rec: 0, tgt: 0, cy: 0, ctd: 0 });
  if (p.kind === 'pass') { const q = B(p.qb.id), r = B(p.to.id); q.a++; r.tgt++; if (p.comp) { q.c++; q.py += p.gain; r.rec++; r.cy += p.gain; if (p.td) { q.ptd++; r.ctd++; } } }
  else if (p.kind === 'run') { const r = B(p.who.id); r.car++; r.ry += p.gain; if (p.td) r.rtd++; }
  else if (p.kind === 'int') { const q = B(p.qb.id); q.a++; q.int++; B(p.to.id).tgt++; }
  else if (p.kind === 'fum') { B(p.who.id).car++; }
}
function sbNflBoxHtml(ev, T, box, side) {
  const t = T[side], ab = side === 'a' ? ev.awayAbbr : ev.homeAbbr, col = side === 'a' ? SB_CORAL : SB_TEAL;
  const row = p => { const b = box[p.id] || {}; const td = (b.ptd || 0) + (b.rtd || 0) + (b.ctd || 0);
    return `<tr><td>${p.jersey ? `<span class="muted">#${esc(p.jersey)}</span> ` : ''}${esc(p.name)} <span class="muted">${esc(p.slot || '')}</span></td>
      <td>${p === t.qb ? `${b.c || 0}/${b.a || 0}, ${b.py || 0}` : '<span class="muted">—</span>'}</td><td>${p === t.qb ? `${b.ptd || 0}/${b.int || 0}` : ''}</td>
      <td>${b.car ? `${b.car}-${b.ry}` : '<span class="muted">0</span>'}</td><td>${b.tgt ? `${b.rec}/${b.tgt}, ${b.cy}` : '<span class="muted">0</span>'}</td><td class="b">${(b.rtd || 0) + (b.ctd || 0) || ''}</td>
      <td class="muted">${p === t.qb ? Math.round(p.pyd || 0) + ' py' : p.car >= 1 ? Math.round(p.ryd || 0) + ' ry' : Math.round(p.cyd || 0) + ' cy'}</td></tr>`; };
  return `<div class="sb-box"><div class="sb-boxh" style="border-color:${col}"><b style="color:${col}">${esc(ab)}</b></div><div class="sb-tbl"><table class="xs mono"><thead><tr><th>Player</th><th title="completions/attempts, yards">Pass</th><th title="passing TDs / interceptions">TD/INT</th><th title="carries-yards">Rush</th><th title="catches/targets, yards">Rec</th><th>TD</th><th title="the model's projected yards">Proj</th></tr></thead><tbody>${t.all.map(row).join('')}</tbody></table></div></div>`;
}
function sbNflBroadcast(ev, s, T) {
  const host = $('sbBroad'), n = s.n, rng = mulberry32((hashStr(ev.eventId) ^ (SB.pick * 2654435761)) >>> 0), idx = Math.floor(rng() * n);
  const A = s.simA[idx], H = s.simH[idx], sc = sbNflScript(ev, A, H, (hashStr(ev.eventId) + idx * 7919) >>> 0, T), per = sc.per;
  const fav = s.pHome >= s.pAway ? { ab: ev.homeAbbr, p: s.pHome } : { ab: ev.awayAbbr, p: s.pAway };
  const fig = (sd, k, named) => { const c = sd === 'h' ? SB_TEAL : SB_CORAL, d = sd === 'h' ? '#0f766e' : '#9f1239';
    return `<g class="sb-pl" data-pl="${sd}${k}"><ellipse rx="11" ry="3.5" fill="rgba(0,0,0,.35)"/><g class="sb-legs"><rect x="-6" y="-12" width="4.5" height="12" rx="2" fill="#e5e7eb"/><rect x="1.5" y="-12" width="4.5" height="12" rx="2" fill="#e5e7eb"/></g>
      <rect x="-10" y="-32" width="20" height="22" rx="5" fill="${c}" stroke="${d}" stroke-width="2"/><circle cy="-38" r="7" fill="${c}" stroke="${d}" stroke-width="2"/><rect x="-6" y="-38" width="12" height="3" rx="1.5" fill="#e5e7eb" opacity=".9"/>
      <text class="sb-jn" y="-17" text-anchor="middle" font-size="10" font-weight="900" fill="#0b1220" font-family="sans-serif"></text>${named ? `<text class="sb-nm" y="-50" text-anchor="middle" font-size="11" font-weight="800" fill="#fff" stroke="rgba(0,0,0,.7)" stroke-width="3" paint-order="stroke" font-family="sans-serif"></text>` : ''}</g>`; };
  const F = sbNflHasData() ? sbNflFirstTd(ev) : null;
  host.innerHTML = `<div class="sb-tv">
    <div class="sb-crowd"></div>
    <div class="sb-stage"><svg class="sb-court" viewBox="0 0 940 500" preserveAspectRatio="none">${sbCourtSvg('NFL', ev)}</svg>
      <svg class="sb-sprites" id="sbSprites"><line id="sbLos" stroke="#60a5fa" stroke-width="3" opacity=".9"/><line id="sbFd" stroke="#facc15" stroke-width="3" opacity=".9"/>
      <g id="sbPlayers">${Array.from({ length: 11 }, (_, k) => fig('a', k, k >= 5)).join('')}${Array.from({ length: 11 }, (_, k) => fig('h', k, k >= 5)).join('')}</g>
      <ellipse id="sbBallSh" rx="5" ry="2" fill="rgba(0,0,0,.4)"/><ellipse id="sbBall" rx="7" ry="4.5" fill="#92400e" stroke="#451a03" stroke-width="1.5"/><g id="sbPops"></g></svg></div>
    <div class="sb-slip"><div class="xs muted">MODEL · ${n.toLocaleString()} SIMS</div><div><b>${esc(fav.ab)} to win</b> <span class="mono" style="color:#4ade80">${pct(fav.p)}</span></div><div class="xs muted">Sim #${(idx + 1).toLocaleString()} of ${n.toLocaleString()}</div></div>
    <div class="sb-mini mono"><div><span>${esc(ev.awayAbbr)}</span><b id="sbMa">0</b></div><div><span>${esc(ev.homeAbbr)}</span><b id="sbMh">0</b></div><div class="xs" id="sbMp">${per.lab}1</div></div>
    <div class="sb-feed" id="sbFeed"></div>
    <div class="sb-jb" id="sbJb"><div class="sb-jbt">COIN TOSS</div><div><b style="color:${sc.tossW === 'a' ? SB_CORAL : SB_TEAL}">${esc(sc.tossW === 'a' ? ev.awayAbbr : ev.homeAbbr)}</b> wins and defers</div><div class="xs">${F ? `First TD: <b>${esc(F.pHome >= F.pAway ? ev.homeAbbr : ev.awayAbbr)} ${pct(Math.max(F.pHome, F.pAway), 0)}</b>` : `${esc(sc.recv === 'a' ? ev.awayAbbr : ev.homeAbbr)} receives`}</div></div>
    <div class="sb-bug"><div class="sb-tm" style="--c:${SB_CORAL}"><span>${esc(ev.awayAbbr)}</span><b id="sbBa">0</b></div><div class="sb-tm" style="--c:${SB_TEAL}"><span>${esc(ev.homeAbbr)}</span><b id="sbBh">0</b></div>
      <div class="sb-clk"><span id="sbBp">${per.lab}1</span><b id="sbBc">${per.len}:00</b></div><div class="sb-tick" id="sbTick">KICKOFF</div></div>
  </div>
  <div class="sb-ctl"><button type="button" class="btn-soft xs on" data-sbc="play" id="sbPlay">▶ Play</button><button type="button" class="btn-soft xs" data-sbc="pause" id="sbPause">⏸ Pause</button>${[1, 2, 4, 8].map(v => `<button type="button" class="btn-soft xs ${SBN.speed === v ? 'on' : ''}" data-sbc="${v}">${v}×</button>`).join('')}<button type="button" class="btn-soft xs" data-sbc="end">⏭ Final</button></div>
  ${F ? `<div class="sb-tipwrap"><div class="xs muted sb-tiplab">🏈 First touchdown · real data (same as First TD)</div>${sbNflTdCard(ev, false)}</div>` : ''}
  <div class="sb-facts">
    <div class="sb-fact"><div class="xs muted">Coin toss (this sim)</div><div id="sbTipRes">…</div></div>
    <div class="sb-fact"><div class="xs muted">First score</div><div id="sbFsRes">…</div></div>
    <div class="sb-fact"><div class="xs muted">First touchdown</div><div id="sbFbRes">…</div></div>
  </div>
  <table class="sb-ls mono"><thead><tr><th></th>${Array.from({ length: per.n }, (_, i) => `<th>${per.lab}${i + 1}</th>`).join('')}<th>F</th></tr></thead>
    <tbody><tr><td style="color:${SB_CORAL}">${esc(ev.awayAbbr)}</td>${sc.line.a.map((v, i) => `<td data-lq="a${i}">·</td>`).join('')}<td data-lq="aF">·</td></tr>
    <tr><td style="color:${SB_TEAL}">${esc(ev.homeAbbr)}</td>${sc.line.h.map((v, i) => `<td data-lq="h${i}">·</td>`).join('')}<td data-lq="hF">·</td></tr></tbody></table>
  <div class="sb-boxes" id="sbBoxes"></div>
  <details class="sb-pbpw"><summary class="xs">Full play-by-play</summary><div class="sb-pbp xs" id="sbPbp"></div></details>`;
  sbNflAnimate(ev, sc, A, H, T);
}
function sbNflAnimate(ev, sc, A, H, T) {
  const token = ++SBN.tok; SB.anim++;
  const per = sc.per, plays = sc.plays, box = {}, ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  const dur = p => p.kind === 'toss' ? 3600 : p.kind === 'xp' || p.kind === 'safetypts' ? 900 : p.kind === 'punt' || p.kind === 'fg' ? 1700 : 1500;
  const starts = []; let acc = 0; for (const p of plays) { starts.push(acc); acc += dur(p); } const total = acc;
  const g = {}; for (const sd of ['a', 'h']) for (let k = 0; k < 11; k++) g[sd + k] = document.querySelector(`[data-pl="${sd}${k}"]`);
  const ball = $('sbBall'), bsh = $('sbBallSh'), pops = $('sbPops'), los = $('sbLos'), fd = $('sbFd');
  const spr = $('sbSprites'), stage = spr.parentElement, TH = 42 * Math.PI / 180, PD = 700, refs = [], bench = [];
  let SW = 1, SH = 1;
  const proj = (x, y) => { const u = x / 940 * SW, v = y / 500 * SH, yv = v - SH, Y = SH + yv * Math.cos(TH), Z = yv * Math.sin(TH), k = PD / (PD - Z); return [SW / 2 + (u - SW / 2) * k, SH / 2 + (Y - SH / 2) * k, k]; };
  const X = (sd, yd) => sd === 'a' ? 80 + yd * 7.8 : 860 - yd * 7.8, dir = sd => sd === 'a' ? 1 : -1;     // away drives to the right
  const pos = {}; for (const sd of ['a', 'h']) for (let k = 0; k < 11; k++) pos[sd + k] = [sd === 'a' ? 300 : 640, 60 + k * 38];
  let shown = -1, sA = 0, sH = 0, curP = -1, last = performance.now(), el = 0, bx = 470, by = 250, fsDone = false, ftdDone = false;
  const setTxt = (id, v) => { const e = $(id); if (e && e.textContent !== String(v)) e.textContent = v; };
  const skill = sd => [T[sd].qb, T[sd].rush[0], T[sd].tgt[0], T[sd].tgt[1], T[sd].tgt[2] || T[sd].tgt[0], T[sd].tgt.find(p => /TE/.test(p.slot)) || T[sd].tgt[3] || T[sd].tgt[0]];
  for (const sd of ['a', 'h']) skill(sd).forEach((p, i) => { const e = g[sd + (5 + i)]; if (e && p) { e.querySelector('.sb-jn').textContent = p.jersey || ''; const nmEl = e.querySelector('.sb-nm'); if (nmEl) nmEl.textContent = p.short; e._p = p; } });
  const paintBox = () => { const e = $('sbBoxes'); if (e) e.innerHTML = sbNflBoxHtml(ev, T, box, 'a') + sbNflBoxHtml(ev, T, box, 'h'); };
  const paintLine = (upto, fin) => { for (let i = 0; i < per.n; i++) for (const sd of ['a', 'h']) { const td = document.querySelector(`[data-lq="${sd}${i}"]`); if (td) td.textContent = i < upto || fin ? sc.line[sd][i] : i === upto ? '…' : '·'; }
    for (const [sd, v] of [['a', A], ['h', H]]) { const td = document.querySelector(`[data-lq="${sd}F"]`); if (td) { td.textContent = fin ? v : '·'; td.classList.toggle('b', fin); } } };
  paintBox();
  const pop = (x, y, txt, col) => { [x, y] = proj(x, y); pops.insertAdjacentHTML('beforeend', `<text x="${x}" y="${y}" text-anchor="middle" font-size="26" font-weight="900" fill="${col}" stroke="#0b1220" stroke-width="2" paint-order="stroke" class="sb-pop">${txt}</text>`); const q = pops.lastElementChild; setTimeout(() => q?.remove(), 1100); };
  const feed = (html, cls = '') => { const f = $('sbFeed'); if (f) { f.insertAdjacentHTML('afterbegin', `<div class="${cls}">${html}</div>`); while (f.children.length > 4) f.lastElementChild.remove(); } const pb = $('sbPbp'); if (pb) pb.insertAdjacentHTML('afterbegin', `<div>${html}</div>`); };
  const resolve = i => {
    const p = plays[i];
    if (i >= 2) $('sbJb')?.classList.add('gone');
    if (p.kind === 'toss') { const r = $('sbTipRes'); if (r) r.innerHTML = `<b style="color:${p.side === 'a' ? SB_CORAL : SB_TEAL}">${esc(ab(p.side))}</b> wins, defers · ${esc(ab(p.recv))} receives`; }
    else sbNflCredit(box, p);
    if (p.pts) { const sd = p.kind === 'safetypts' ? p.side : p.side; if (sd === 'a') sA += p.pts; else sH += p.pts; }
    if (!fsDone && p.pts) { fsDone = true; const r = $('sbFsRes'); if (r) r.innerHTML = `<b>${esc(ab(p.side))}</b> <span class="muted">${p.td ? 'touchdown' : p.kind === 'fg' ? 'field goal' : p.kind === 'safetypts' ? 'safety' : ''} · ${sbClock(p.t, per)}</span>`; }
    if (!ftdDone && p.td) { ftdDone = true; const who = p.kind === 'pass' ? p.to : p.who, r = $('sbFbRes'); if (r) r.innerHTML = `<b>${esc(who.name)}</b> <span class="muted">(${esc(ab(p.side))}) · ${p.kind === 'pass' ? `${p.gain}-yd catch` : `${p.gain}-yd run`} · ${sbClock(p.t, per)}</span>`; }
    feed(`<span class="muted">${p.kind === 'toss' ? `${per.lab}1 ${per.len}:00` : sbClock(p.t, per)}</span> ${sbNflText(p, ev)}`, p.pts ? (p.side === 'a' ? 'ca' : 'ch') : '');
    setTxt('sbBa', sA); setTxt('sbBh', sH); setTxt('sbMa', sA); setTxt('sbMh', sH);
    setTxt('sbTick', sbNflText(p, ev).replace(/<[^>]+>/g, '').toUpperCase());
    if (p.td) pop(X(p.side, 100), 250, 'TOUCHDOWN', p.side === 'a' ? SB_CORAL : SB_TEAL); else if (p.kind === 'fg') pop(X(p.side, 100), 230, '+3', p.side === 'a' ? SB_CORAL : SB_TEAL); else if (p.kind === 'safetypts') pop(470, 230, 'SAFETY', '#fbbf24'); else if (p.kind === 'int' || p.kind === 'fum') pop(X(p.side, p.y0 + 5), 230, p.kind === 'int' ? 'INTERCEPTED' : 'FUMBLE', '#fbbf24');
    if (i % 3 === 0 || p.pts) paintBox();
  };
  const finish = () => {
    for (let i = shown + 1; i < plays.length; i++) if (plays[i].kind !== 'toss') sbNflCredit(box, plays[i]);
    const r1 = $('sbTipRes'); if (r1 && shown < 0) r1.innerHTML = `<b>${esc(ab(sc.tossW))}</b> wins, defers`;
    if (!fsDone && sc.firstScore) { const r = $('sbFsRes'); if (r) r.innerHTML = `<b>${esc(ab(sc.firstScore.side))}</b> <span class="muted">${sbClock(sc.firstScore.t, per)}</span>`; }
    if (!ftdDone && sc.firstTd) { const who = sc.firstTd.kind === 'pass' ? sc.firstTd.to : sc.firstTd.who, r = $('sbFbRes'); if (r) r.innerHTML = `<b>${esc(who.name)}</b> <span class="muted">(${esc(ab(sc.firstTd.side))}) · ${sbClock(sc.firstTd.t, per)}</span>`; }
    if (!sc.firstTd) { const r = $('sbFbRes'); if (r) r.innerHTML = '<span class="muted">no touchdowns</span>'; }
    const pb = $('sbPbp'); if (pb && shown < plays.length - 1) pb.innerHTML = plays.map(p => `<div><span class="muted">${p.kind === 'toss' ? `${per.lab}1 ${per.len}:00` : sbClock(p.t, per)}</span> ${sbNflText(p, ev)}</div>`).reverse().join('');
    shown = plays.length - 1; $('sbJb')?.classList.add('gone');
    setTxt('sbBa', A); setTxt('sbBh', H); setTxt('sbMa', A); setTxt('sbMh', H); setTxt('sbBp', 'FINAL'); setTxt('sbMp', 'FINAL'); setTxt('sbBc', ''); paintLine(per.n, true); paintBox();
    setTxt('sbTick', `FINAL · ${H > A ? ev.homeAbbr : A > H ? ev.awayAbbr : 'TIE'}${A !== H ? ` WINS ${Math.max(A, H)}–${Math.min(A, H)}` : ` ${A}–${H}`} · ONE OF ${SB.sim.n.toLocaleString()} SIMS`);
    SBN.done = true; $('sbPause')?.classList.remove('on'); const pl = $('sbPlay'); if (pl) { pl.textContent = '↻ Replay'; pl.classList.remove('on'); }
    // leave both teams lined up
    SW = stage.clientWidth || 1; SH = stage.clientHeight || 1; spr.setAttribute('viewBox', `0 0 ${SW} ${SH}`); const base = SW / 940 * (SW < 560 ? 1.3 : 0.85);
    for (const id in g) { const e = g[id]; if (!e) continue; const k = +id.slice(1), [px, py, dk] = proj(id[0] === 'a' ? 430 : 510, 50 + k * 40); e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk).toFixed(3)})`); }
    los.setAttribute('opacity', 0); fd.setAttribute('opacity', 0);
  };
  SBN.finish = finish;
  // formation targets (field coords) for the offence and defence at a line of scrimmage
  const OFF = [[-8, 250], [-8, 222], [-8, 278], [-8, 194], [-8, 306], [-32, 250], [-58, 262], [-12, 40], [-12, 460], [-14, 400], [-10, 334]];   // OL×5, QB, RB, WR, WR, WR3, TE
  const DEF = [[10, 236], [10, 264], [10, 205], [10, 295], [45, 210], [45, 290], [45, 250], [24, 46], [24, 454], [120, 160], [120, 340]];   // DL×4, LB×3, CB×2, S×2
  const frame = now => {
    if (token !== SBN.tok || !document.body.contains(ball)) return;
    const dt = Math.min(64, now - last); last = now;
    if (!SBN.paused) el += dt * SBN.speed;
    if (el >= total) return finish();
    let i = shown < 0 ? 0 : shown; while (i + 1 < plays.length && starts[i + 1] <= el) i++;
    const p = plays[i], ph = (el - starts[i]) / dur(p);
    for (let j = shown + 1; j < i; j++) { resolve(j); shown = j; }
    if (shown < i && ph >= (p.kind === 'toss' ? 0.7 : 0.82)) { resolve(i); shown = i; }
    const pIdx = Math.min(per.n - 1, Math.floor(p.t || 0));
    if (pIdx !== curP) { curP = pIdx; setTxt('sbBp', `${per.lab}${pIdx + 1}`); setTxt('sbMp', `${per.lab}${pIdx + 1}`); paintLine(pIdx, false); }
    const nextT = plays[i + 1]?.t ?? per.n, tt = (p.t || 0) + (nextT - (p.t || 0)) * Math.min(1, ph);
    setTxt('sbBc', sbClock(Math.min(per.n - 1e-6, tt), per).split(' ')[1]);
    if (stage.clientWidth !== SW || stage.clientHeight !== SH) { SW = stage.clientWidth || 1; SH = stage.clientHeight || 1; spr.setAttribute('viewBox', `0 0 ${SW} ${SH}`); }
    // ---- targets ----
    const O = p.kind === 'toss' ? sc.recv : p.side, D = O === 'a' ? 'h' : 'a', dO = dir(O), tgt = {};
    const y0 = p.kind === 'toss' ? 25 : clamp(p.y0 ?? 25, 1, 99), lx = X(O, y0);
    let bxT = lx, byT = 250, lift = 0;
    OFF.forEach(([dx, yy], k) => { tgt[O + k] = [lx + dx * dO, yy]; });
    DEF.forEach(([dx, yy], k) => { tgt[D + k] = [lx + dx * dO, yy]; });
    const snap = clamp((ph - 0.25) / 0.55, 0, 1);                  // 0 = pre-snap, 1 = whistle
    const carrierKey = who => { const k = skill(O).indexOf(who); return k >= 0 ? O + (5 + k) : O + '6'; };
    if (p.kind === 'toss') { for (const sd of ['a', 'h']) for (let k = 0; k < 11; k++) tgt[sd + k] = [sd === 'a' ? 380 - (k % 3) * 22 : 560 + (k % 3) * 22, 110 + k * 28]; tgt['a5'] = [450, 250]; tgt['h5'] = [490, 250]; bxT = 470; byT = 250; lift = ph < 0.6 ? Math.sin(ph / 0.6 * Math.PI) * 50 : 0; }
    else if (p.kind === 'run' || p.kind === 'fum' || p.kind === 'safetyplay') {
      const ck = carrierKey(p.who), gx = X(O, clamp(y0 + (p.gain || 0) * snap, -2, 101));
      if (snap > 0) { tgt[ck] = [gx, 250 + Math.sin(ph * 6) * 30]; for (let k = 0; k < 7; k++) tgt[D + k] = [gx + dO * (14 + k * 4), 230 + k * 7]; }
      bxT = snap > 0.1 ? (pos[ck] || [gx])[0] + 6 : lx; byT = snap > 0.1 ? (pos[ck] || [0, 250])[1] : 250;
      if (p.kind === 'fum' && ph > 0.75) { bxT += 20 * dO; lift = 6; }
    } else if (p.kind === 'pass' || p.kind === 'int' || p.kind === 'two') {
      const qbK = O + '5', to = p.to, rk = carrierKey(to), gain = p.kind === 'two' ? 100 - y0 : p.kind === 'int' ? 18 : (p.gain || 12);
      const rx = X(O, clamp(y0 + gain * Math.min(1, snap * 1.3), -2, 101)), ry = 120 + ((hashStr(to.id) % 260));
      if (snap > 0) { tgt[qbK] = [lx - dO * (32 + 22 * Math.min(1, snap * 2)), 250]; tgt[rk] = [rx, ry]; tgt[D + 7] = [rx + dO * 12, ry + 18]; tgt[D + 9] = [rx + dO * 30, ry - 20]; }
      const throwAt = 0.45, catchAt = 0.75;
      if (ph < 0.25 + 0.55 * throwAt) { bxT = (pos[qbK] || [lx])[0]; byT = 250; }
      else if (ph < 0.25 + 0.55 * catchAt) { const u = (ph - 0.25 - 0.55 * throwAt) / (0.55 * (catchAt - throwAt)), q = pos[qbK] || [lx, 250], r = pos[rk] || [rx, ry]; bxT = q[0] + (r[0] - q[0]) * u; byT = q[1] + (r[1] - q[1]) * u; lift = Math.sin(u * Math.PI) * 60; }
      else if (p.comp || p.kind === 'two') { bxT = (pos[rk] || [rx])[0]; byT = (pos[rk] || [0, ry])[1]; }
      else if (p.kind === 'int') { bxT = (pos[D + 7] || [rx])[0]; byT = (pos[D + 7] || [0, ry])[1]; }
      else { bxT = rx + dO * 25; byT = ry + 30; lift = 0; }
    } else if (p.kind === 'punt' || p.kind === 'fg' || p.kind === 'xp') {
      tgt[O + 6] = [lx - dO * 70, 250];
      const land = p.kind === 'punt' ? X(O, clamp(y0 + p.dist, 0, 100)) : X(O, 110), u = clamp((ph - 0.3) / 0.5, 0, 1);
      const from = lx - dO * 70; bxT = from + (land - from) * u; byT = 250; lift = Math.sin(u * Math.PI) * (p.kind === 'punt' ? 120 : 80);
      if (p.kind === 'punt') for (let k = 7; k < 11; k++) tgt[O + k] = [lx + dO * (u * p.dist * 7.8), 150 + (k - 7) * 60];
    } else if (p.kind === 'downs' || p.kind === 'safetypts') { bxT = lx; byT = 250; }
    // lines: line of scrimmage (blue) and first-down marker (yellow)
    { const show = !['toss', 'xp', 'safetypts'].includes(p.kind); const a1 = proj(lx, 4), a2 = proj(lx, 496), fx = X(O, Math.min(100, y0 + 10)), b1 = proj(fx, 4), b2 = proj(fx, 496);
      los.setAttribute('x1', a1[0]); los.setAttribute('y1', a1[1]); los.setAttribute('x2', a2[0]); los.setAttribute('y2', a2[1]); los.setAttribute('opacity', show ? 0.9 : 0);
      fd.setAttribute('x1', b1[0]); fd.setAttribute('y1', b1[1]); fd.setAttribute('x2', b2[0]); fd.setAttribute('y2', b2[1]); fd.setAttribute('opacity', show && p.kind !== 'fg' && p.kind !== 'punt' ? 0.9 : 0); }
    // ---- move ----
    const t = now / 1000, k = 1 - Math.exp(-dt * SBN.speed / 230), base = SW / 940 * (SW < 560 ? 1.3 : 0.85), order = [];
    for (const id in g) { const e = g[id]; if (!e) continue; const tg = tgt[id] || pos[id], w = id.length * 1.3 + (+id.slice(1)) * 0.7;
      const gx = tg[0] + Math.sin(t * 1.4 + w) * 3, gy = tg[1] + Math.cos(t * 1.2 + w) * 3, ox = pos[id][0], oy = pos[id][1];
      pos[id][0] += (gx - ox) * k; pos[id][1] += (gy - oy) * k;
      const sp = Math.hypot(pos[id][0] - ox, pos[id][1] - oy), [px, py, dk] = proj(pos[id][0], pos[id][1]);
      e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${(base * dk).toFixed(3)})`);
      e.firstElementChild.nextElementSibling.setAttribute('transform', sp > 0.3 ? `translate(0 ${(Math.sin(t * 15 + w) * 1.4).toFixed(2)})` : '');
      order.push([py, e]); }
    order.sort((x, y) => x[0] - y[0]); const gp = $('sbPlayers'); order.forEach(([, e], j) => { if (gp.children[j] !== e) gp.insertBefore(e, gp.children[j]); });
    const kb = lift ? 1 : 1 - Math.exp(-dt * SBN.speed / 80); bx += (bxT - bx) * kb; by += (byT - by) * kb;
    { const [px, py, dk] = proj(bx, by), s2 = base * dk; ball.setAttribute('cx', px.toFixed(1)); ball.setAttribute('cy', (py - 10 * s2 - lift * s2).toFixed(1)); ball.setAttribute('rx', (7 * s2).toFixed(1)); ball.setAttribute('ry', (4.5 * s2).toFixed(1));
      bsh.setAttribute('cx', px.toFixed(1)); bsh.setAttribute('cy', py.toFixed(1)); bsh.setAttribute('rx', (5 * s2).toFixed(1)); bsh.setAttribute('ry', (2 * s2).toFixed(1)); }
    if (p.kind !== 'toss') { const dn = ['', '1st', '2nd', '3rd', '4th'][1 + (i % 4)]; if (!['xp', 'fg', 'punt', 'safetypts'].includes(p.kind) && shown < i) setTxt('sbTick', `${ab(O)} BALL · ${dn} & ${Math.max(1, 10 - ((i * 3) % 10))} · ${y0 >= 50 ? `${ab(D)} ${100 - y0}` : `${ab(O)} ${y0}`}`); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/* ---------- 3. margin histogram with a sim counter ---------- */
function sbBins(s, upto) {
  const sp = s.ev.sport, poisson = SPORTS[sp].kind === 'poisson';
  const w = poisson ? 1 : sp === 'NBA' || sp === 'CBB' ? 2 : sp === 'NFL' || sp === 'CFB' ? 3 : 2;
  const srt = s.marSorted, n = s.n;
  const lim = Math.max(poisson ? 4 : 10, Math.abs(srt[Math.floor(n * 0.005)]), Math.abs(srt[Math.floor(n * 0.995)]));
  const kMax = Math.ceil(lim / w);                     // bins per side
  const neg = new Float64Array(kMax), pos = new Float64Array(kMax); let tie = 0;
  for (let i = 0; i < upto; i++) {
    const m = s.mar[i];
    if (m === 0) { tie++; continue; }
    // positive margins are shifted down by one before binning, so 1..w lands in the first bin right of zero
    // (without the shift that bin would only hold w-1 integer margins and look short when there are no ties)
    if (m > 0) pos[Math.min(kMax - 1, Math.floor((m - 1) / w))]++;
    else neg[Math.min(kMax - 1, Math.floor((-m - 1) / w))]++;
  }
  return { w, kMax, neg, pos, tie };
}
function sbHist(ev, s) {
  const host = $('sbHist'); if (!host) return;
  const token = ++SB.hAnim, n = s.n, full = sbBins(s, n), kMax = full.kMax, w = full.w;
  const hasTie = Boolean(SPORTS[ev.sport].draws) || full.tie > 0;
  const max = Math.max(...full.neg, ...full.pos, full.tie);
  const W = host.clientWidth && host.clientWidth < 600 ? 520 : 1000, Hh = W < 600 ? 300 : 260, padB = 30, cols = kMax * 2 + (hasTie ? 1 : 0), bw = W / cols;
  const xOfNeg = k => (kMax - 1 - k) * bw, xOfPos = k => (kMax + (hasTie ? 1 : 0) + k) * bw, zeroX = kMax * bw + (hasTie ? bw / 2 : 0);
  const lab = k => `${k * w + 1}${w > 1 ? '–' + (k + 1) * w : ''}`;
  let bars = '';
  for (let k = 0; k < kMax; k++) {
    bars += `<rect data-b="n${k}" x="${(xOfNeg(k) + 1).toFixed(1)}" width="${(bw - 2).toFixed(1)}" y="${Hh - padB}" height="0" rx="2" fill="${SB_CORAL}"><title>${esc(ev.awayAbbr)} by ${lab(k)}${k === kMax - 1 ? '+' : ''}: ${pct(full.neg[k] / n)}</title></rect>`;
    bars += `<rect data-b="p${k}" x="${(xOfPos(k) + 1).toFixed(1)}" width="${(bw - 2).toFixed(1)}" y="${Hh - padB}" height="0" rx="2" fill="${SB_TEAL}"><title>${esc(ev.homeAbbr)} by ${lab(k)}${k === kMax - 1 ? '+' : ''}: ${pct(full.pos[k] / n)}</title></rect>`;
  }
  if (hasTie) bars += `<rect data-b="t" x="${(kMax * bw + 1).toFixed(1)}" width="${(bw - 2).toFixed(1)}" y="${Hh - padB}" height="0" rx="2" fill="#94a3b8"><title>Draw: ${pct(full.tie / n)}</title></rect>`;
  const ticks = [], step = Math.max(1, Math.ceil(kMax / 5)), half = hasTie ? bw / 2 : 0;
  for (let k = step; k < kMax; k += step) ticks.push([zeroX + half + k * bw, `+${k * w}`], [zeroX - half - k * bw, `−${k * w}`]);
  host.innerHTML = `<div class="sb-hhead"><div><span class="sb-count mono" id="sbCount">0</span> <span class="muted">/ ${n.toLocaleString()} sims</span></div><div class="sb-won" id="sbWon">&nbsp;</div></div>
    <svg viewBox="0 0 ${W} ${Hh}" class="sb-hsvg" role="img" aria-label="Histogram of simulated final margins">
      <line x1="0" x2="${W}" y1="${Hh - padB}" y2="${Hh - padB}" stroke="var(--line-2)"/>
      ${bars}
      <line x1="${zeroX}" x2="${zeroX}" y1="8" y2="${Hh - padB + 4}" stroke="#e2e8f0" stroke-dasharray="4 4"/>
      <text x="${zeroX}" y="${Hh - 8}" fill="#e2e8f0" font-size="12" text-anchor="middle" font-weight="700">0</text>
      ${ticks.map(([x, t]) => x > 10 && x < W - 10 ? `<text x="${x.toFixed(1)}" y="${Hh - 10}" fill="#94a3b8" font-size="11" text-anchor="middle">${t}</text>` : '').join('')}
      ${(() => { const V = sbVegas(ev); if (V?.spread == null) return ''; const m = -V.spread;
        let x = m === 0 ? zeroX : m > 0 ? zeroX + half + ((m - 0.5) / w) * bw : zeroX - half - ((-m - 0.5) / w) * bw; x = Math.max(4, Math.min(W - 4, x));
        return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="30" y2="${Hh - padB}" stroke="#fbbf24" stroke-width="2" stroke-dasharray="6 4"/><text x="${x.toFixed(1)}" y="${x > W - 120 ? 44 : 44}" fill="#fbbf24" font-size="12" font-weight="800" text-anchor="${x > W - 140 ? 'end' : x < 140 ? 'start' : 'middle'}" stroke="#0b1220" stroke-width="3" paint-order="stroke">Vegas ${esc(sbFmtSpread(ev, V.spread))}</text>`; })()}
      <text x="8" y="18" fill="${SB_CORAL}" font-size="12" font-weight="700">← ${esc(ev.awayAbbr)} wins</text>
      <text x="${W - 8}" y="18" fill="${SB_TEAL}" font-size="12" font-weight="700" text-anchor="end">${esc(ev.homeAbbr)} wins →</text>
    </svg>
    <div class="xs muted">${sbVegas(ev)?.spread != null ? '<span style="color:#fbbf24">┆</span> amber line = where the Vegas spread lands (for comparison only). ' : ''}Each bar = ${w === 1 ? 'one exact margin' : `a ${w}-point band of final margins`} (${esc(ev.homeAbbr)} score − ${esc(ev.awayAbbr)} score); the end bars include everything past them. Sims come from the model's ratings, injuries and home edge only — the betting lines are never used.</div>`;
  const paint = upto => {
    const b = upto >= n ? full : sbBins(s, upto);
    const hOf = v => max ? v / max * (Hh - padB - 28) : 0;     // bars fill up as the sims come in
    for (let k = 0; k < kMax; k++) for (const [id, v] of [[`n${k}`, b.neg[k]], [`p${k}`, b.pos[k]]]) {
      const r = host.querySelector(`[data-b="${id}"]`); if (!r) continue; const hh = hOf(v);
      r.setAttribute('height', hh.toFixed(1)); r.setAttribute('y', (Hh - padB - hh).toFixed(1)); }
    if (hasTie) { const r = host.querySelector('[data-b="t"]'), hh = hOf(b.tie); r.setAttribute('height', hh.toFixed(1)); r.setAttribute('y', (Hh - padB - hh).toFixed(1)); }
    $('sbCount').textContent = Math.round(upto).toLocaleString();
    let hw = 0; for (let k = 0; k < kMax; k++) hw += b.pos[k];
    if (upto >= n) $('sbWon').innerHTML = `<b style="color:${SB_TEAL}">${esc(ev.homeName || ev.homeAbbr)}</b> won <b class="mono">${pct(hw / n)}</b> of them.`;
    else $('sbWon').innerHTML = `<span class="muted">${esc(ev.homeAbbr)} winning ${pct(upto ? hw / upto : 0)} so far…</span>`;
  };
  const dur = 2200, t0 = performance.now();
  const step2 = now => { if (token !== SB.hAnim || !document.body.contains(host)) return; const f = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - f, 3); paint(Math.max(1, Math.round(n * e))); if (f < 1) requestAnimationFrame(step2); };
  requestAnimationFrame(step2);
}

/* Vegas line for comparison only: ESPN's free line already on the event (or one you already loaded elsewhere).
   Never fetched from here, never fed into the sims. spread = home spread (negative = home favoured). */
function sbVegas(ev) {
  const L = linesFor(ev), sp = L.spread, tot = L.total, ml = L.homeMl != null && L.awayMl != null ? noVig(L.awayMl, L.homeMl) : null;
  if (sp == null && tot == null && !ml) return null;
  return { spread: sp, total: isSoc(ev.sport) && !(ev.odds?.total || STORE.lines[`${ev.sport}:${ev.eventId}`]?.total) ? null : tot, ml, homeMl: L.homeMl, awayMl: L.awayMl };
}
const sbFmtSpread = (ev, sp) => sp == null ? '—' : sp === 0 ? 'Pick' : sp < 0 ? `${ev.homeAbbr} ${sp}` : `${ev.awayAbbr} −${sp}`;
const sbFmtMl = o => o == null ? '' : o > 0 ? `+${o}` : String(o);
/* ---------- 4. results cards ---------- */
function sbCardsHtml(ev, s) {
  const A = ev.homeAbbr, B = ev.awayAbbr, mm = s.medMargin;
  const marg = mm === 0 ? 'Even' : `${mm > 0 ? A : B} by ${Math.abs(mm)}`;
  const draw = SPORTS[ev.sport].draws ? ` · draw ${pct(s.pDraw)}` : '';
  const V = sbVegas(ev);
  let cover = null, over = null;
  if (V?.spread != null) { const need = -V.spread; let c = 0, pu = 0; for (let i = 0; i < s.n; i++) { if (s.mar[i] > need) c++; else if (s.mar[i] === need) pu++; } cover = { home: c / s.n, push: pu / s.n }; }
  if (V?.total != null) { let o = 0; for (let i = 0; i < s.n; i++) if (s.simA[i] + s.simH[i] > V.total) o++; over = o / s.n; }
  const vline = h => V ? `<div class="sb-vg xs">${h}</div>` : '';
  const out = `<div class="sb-cards">
    <div class="sb-card"><div class="xs muted">Win probability</div><div class="sb-big"><span style="color:${SB_TEAL}">${esc(A)} ${pct(s.pHome)}</span></div>
      <div class="sb-split"><i style="width:${(s.pAway * 100).toFixed(1)}%;background:${SB_CORAL}"></i>${SPORTS[ev.sport].draws ? `<i style="width:${(s.pDraw * 100).toFixed(1)}%;background:#94a3b8"></i>` : ''}<i style="width:${(s.pHome * 100).toFixed(1)}%;background:${SB_TEAL}"></i></div>
      <div class="xs muted">${esc(B)} ${pct(s.pAway)}${draw}</div>
      ${vline(V?.ml ? `Vegas ${esc(A)} ${sbFmtMl(V.homeMl)} / ${esc(B)} ${sbFmtMl(V.awayMl)} → <b>${esc(A)} ${pct(V.ml.home)}</b> no-vig · model ${s.pHome >= V.ml.home ? '+' : '−'}${(Math.abs(s.pHome - V.ml.home) * 100).toFixed(1)}%` : 'Vegas moneyline not posted')}</div>
    <div class="sb-card"><div class="xs muted">Median margin</div><div class="sb-big" style="color:${mm > 0 ? SB_TEAL : mm < 0 ? SB_CORAL : 'var(--text)'}">${esc(marg)}</div><div class="xs muted">half the sims land on each side of this</div>
      ${vline(V?.spread != null ? `Vegas <b>${esc(sbFmtSpread(ev, V.spread))}</b> · model ${mm + V.spread >= 0 ? `${A} +${(mm + V.spread).toFixed(1)}` : `${B} +${(-(mm + V.spread)).toFixed(1)}`} vs. the line · ${esc(A)} covers in <b>${pct(cover.home)}</b> of sims${cover.push > 0.001 ? `, push ${pct(cover.push)}` : ''}` : 'Vegas spread not posted')}</div>
    <div class="sb-card"><div class="xs muted">Median projected total</div><div class="sb-big">${s.medTotal}</div><div class="xs muted">avg score ${esc(B)} ${s.avgAway.toFixed(1)} – ${esc(A)} ${s.avgHome.toFixed(1)}</div>
      ${vline(V?.total != null ? `Vegas <b>${V.total}</b> · model ${s.medTotal >= V.total ? '+' : ''}${(s.medTotal - V.total).toFixed(1)} · over in <b>${pct(over)}</b> of sims` : 'Vegas total not posted')}</div>
  </div>${V ? `<div class="xs muted">Vegas numbers are ESPN's free line, shown only to compare. They don't change the model's numbers and cost no API credits.</div>` : ''}`;
  return out;
}

/* Vegas prop lines for Sim Breakdown.
   1) free: reuse any odds this browser already holds for the game (Prop Outliers / Simulator caches);
   2) on request only: one per-event call through the shared server cache (a cache HIT costs 0 credits). */
const SB_PROP_TTL = 3600;   // loaded prop lines are kept and reused for 1 hour (also the server-cache window)
const sbPropAge = ev => { const t = STORE.sbPropAt?.[`${ev.sport}:${ev.eventId}`]; return t ? (Date.now() - t) / 1000 : null; };
function sbPropMarkets(s) { const m = [...new Set((s.players || []).filter(r => !r.binary).map(r => MODEL_TO_ODDS[r.market]).filter(Boolean))]; if ((s.players || []).some(r => r.market === 'anytime_td')) m.push('player_anytime_td', 'player_1st_td'); return m; }
// Vegas TD scorer odds (yes/no markets): no-vig chance per player, averaged over books, and the best Yes price
function sbParseTdOdds(data) {
  const acc = { any: {}, first: {} };
  for (const bm of data?.bookmakers || []) for (const m of bm.markets || []) {
    const kind = m.key === 'player_anytime_td' ? 'any' : m.key === 'player_1st_td' ? 'first' : null; if (!kind) continue;
    const yes = {}, no = {};
    for (const o of m.outcomes || []) { const who = o.description || (/^(yes|no)$/i.test(o.name) ? '' : o.name); if (!who || !Number.isFinite(+o.price)) continue; (/^no$/i.test(o.name) ? no : yes)[normName(who)] = { name: who, price: +o.price }; }
    const tot = kind === 'first' ? Object.values(yes).reduce((a, q) => a + implied(q.price), 0) : 0;   // first-TD: the whole board adds to 100% + vig
    for (const [k, q] of Object.entries(yes)) {
      const fair = kind === 'first' ? (tot > 0 ? implied(q.price) / tot : null) : (no[k] ? devig(q.price, no[k].price) : implied(q.price) / 1.07);
      const a = (acc[kind][k] ||= { name: q.name, fs: [], best: null, oneSided: !no[k] && kind === 'any' });
      if (fair != null) a.fs.push(fair); if (!a.best || q.price > a.best.price) a.best = { price: q.price, book: bm.title || bm.key };
    }
  }
  for (const kind of ['any', 'first']) for (const a of Object.values(acc[kind])) a.fair = a.fs.length ? a.fs.reduce((x, y) => x + y, 0) / a.fs.length : null;
  return acc;
}
function sbSaveTdOdds(ev, data, t) {
  const o = sbParseTdOdds(data); if (!Object.keys(o.any).length && !Object.keys(o.first).length) return 0;
  (STORE.sbTdBook ||= {})[`${ev.sport}:${ev.eventId}`] = { t, any: o.any, first: o.first };
  for (const k of Object.keys(STORE.sbTdBook)) if (Date.now() - STORE.sbTdBook[k].t > 3 * 864e5) delete STORE.sbTdBook[k];
  save(); return Object.keys(o.any).length + Object.keys(o.first).length;
}
function sbFillProps(ev, s, data, t) {
  const groups = buildGroups(data, ev.sport), find = playerIndex(groups); let n = 0;
  for (const r of s.players || []) {
    if (r.binary) continue; const base = MODEL_TO_ODDS[r.market]; if (!base) continue;
    const cur = STORE.propBook[r.id]; if (cur && cur.auto !== true) continue;       // a line typed in by hand wins
    const g = find(r.name, base); if (!g) continue; const m = mainLineQuotes(g); if (!m || (!m.over && !m.under)) continue;
    STORE.propBook[r.id] = { line: m.line, over: m.over?.price ?? null, under: m.under?.price ?? null, overBook: m.over?.title || '', underBook: m.under?.title || '', nBooks: m.nBooks, auto: true, t };
    n++;
  }
  if (n) save();
  return n;
}
function sbPropsFromCache(ev, s) {
  if (!OL_SPORTS[ev.sport]) return 0;
  const ttl = SB_PROP_TTL * 1000, now = Date.now(), cands = [];
  for (const v of OL.data.values()) if (v.sport === ev.sport && v.data) cands.push({ data: v.data, t: v.t });
  for (const c of Object.values(olCacheLoad())) if (c.data) cands.push({ data: c.data, t: c.t });
  const mine = cands.filter(c => now - c.t < ttl && c.data.home_team && glMatch(ev, [c.data])).sort((a, b) => b.t - a.t);
  let n = 0; for (const c of mine) n += sbFillProps(ev, s, c.data, c.t);
  if (mine[0] && ['NFL', 'CFB'].includes(ev.sport) && !STORE.sbTdBook?.[`${ev.sport}:${ev.eventId}`]) sbSaveTdOdds(ev, mine[0].data, mine[0].t);
  if (n && mine[0]) { const k = `${ev.sport}:${ev.eventId}`; (STORE.sbPropAt ||= {}); if (!(STORE.sbPropAt[k] > mine[0].t)) { STORE.sbPropAt[k] = mine[0].t; save(); } }
  return n;
}
async function sbLoadProps(ev, s) {
  const btn = $('sbLoadProps'), msg = $('sbPropMsg'), say = t => { if (msg) msg.textContent = t; };
  if (!hasOdds()) return say('Odds server not available.');
  const age = sbPropAge(ev);
  if (age !== null && age < SB_PROP_TTL && !(['NFL', 'CFB'].includes(ev.sport) && !STORE.sbTdBook?.[`${ev.sport}:${ev.eventId}`])) { say(`Already loaded ${Math.max(1, Math.round(age / 60))} min ago: using the saved lines (free) until ${new Date(Date.now() + (SB_PROP_TTL - age) * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`); return; }
  if (btn) btn.disabled = true; say('Loading this game\'s prop lines…');
  try {
    const list = await oddsEventList(ev.sport), oe = matchOddsEvent(ev, list);
    if (!oe) { say('This game isn\'t on the sportsbooks yet.'); return; }
    const mk = sbPropMarkets(s); if (!mk.length) { say('No prop markets for this game.'); return; }
    const data = await olOddsGet(`${OL_SPORTS[ev.sport].key}/events/${oe.id}/odds`, { ...bookParams(), markets: mk.join(','), oddsFormat: 'american' }, SB_PROP_TTL);
    const t = Date.now(), cache = olCacheLoad(); cache[oe.id] = { t, mk: mk.join(','), bk: STORE.ol.books, data: { ...data, id: oe.id } }; olCacheSave(cache);
    let n = sbFillProps(ev, s, data, t);
    if (['NFL', 'CFB'].includes(ev.sport)) n += sbSaveTdOdds(ev, data, t);
    if (n) { (STORE.sbPropAt ||= {})[`${ev.sport}:${ev.eventId}`] = t; save(); }
    say(n ? `Loaded ${n} Vegas prop lines.` : 'The books haven\'t posted player props for this game yet (usually up by the afternoon).');
    { const f = $('sbFtdAll'); if (f && APP.view === 'breakdown' && SB.eid === ev.eventId) f.innerHTML = sbFtdAllHtml(ev, s); }
    const el = $('sbOU'); if (el && APP.view === 'breakdown' && SB.eid === ev.eventId) { el.innerHTML = sbOUHtml(ev, s); const m2 = $('sbPropMsg'); if (m2) m2.textContent = n ? `Loaded ${n} Vegas prop lines.` : 'The books haven\'t posted player props for this game yet.'; }
  } catch (e) { say(/401|429/.test(e.message) ? 'Odds API key problem (' + e.message + ')' : 'Couldn\'t load lines: ' + e.message); }
  finally { const b = $('sbLoadProps'); if (b) b.disabled = false; }
}
/* ---------- overs & unders: game total + player props. Model % comes from the sims / player projections;
   Vegas lines are only ones already on the page (ESPN's free total, prop lines loaded earlier in Simulator / Prop Finder).
   Nothing is fetched here. ---------- */
function sbOUHtml(ev, s) {
  const V = sbVegas(ev), n = s.n, A = ev.homeAbbr, B = ev.awayAbbr;
  const overAt = L => { let o = 0, u = 0; for (let i = 0; i < n; i++) { const t = s.simA[i] + s.simH[i]; if (t > L) o++; else if (t < L) u++; } return { o: o / n, u: u / n, p: 1 - (o + u) / n }; };
  const step = s.cfg?.kind === 'poisson' || ev.sport === 'NHL' || isSoc(ev.sport) ? 1 : ev.sport === 'NFL' || ev.sport === 'CFB' ? 3 : 5;
  const base = V?.total ?? Math.round(s.medTotal) + 0.5, rows = [-2, -1, 0, 1, 2].map(k => base + k * step).filter(L => L > 0);
  const L0 = V?.total;
  const vgO = L0 != null ? devig(linesFor(ev).overOdds, linesFor(ev).underOdds) : null;
  const tot = `<div class="sb-tbl"><table class="xs mono sb-ou"><thead><tr><th>Game total</th><th>Model over</th><th>Model under</th><th>Vegas</th><th>Vegas over (no-vig)</th><th>Model vs Vegas</th></tr></thead><tbody>
    ${rows.map(L => { const r = overAt(L), isV = L0 != null && L === L0, ov = linesFor(ev).overOdds, un = linesFor(ev).underOdds;
      return `<tr class="${isV ? 'vg' : ''}"><td><b>${L}</b>${isV ? ' <span class="sb-vtag">VEGAS</span>' : ''}</td><td class="${r.o >= 0.5 ? 'g' : ''}">${pct(r.o)}</td><td class="${r.u > 0.5 ? 'g' : ''}">${pct(r.u)}${r.p > 0.004 ? ` <span class="muted">push ${pct(r.p, 0)}</span>` : ''}</td>
        <td>${isV ? `O ${sbFmtMl(ov) || '—'} / U ${sbFmtMl(un) || '—'}` : '<span class="muted">alt</span>'}</td><td>${isV && vgO != null ? pct(vgO) : '<span class="muted">—</span>'}</td>
        <td>${isV && vgO != null ? `<b style="color:${r.o - vgO >= 0 ? '#4ade80' : '#fb7185'}">Over ${r.o - vgO >= 0 ? '+' : '−'}${(Math.abs(r.o - vgO) * 100).toFixed(1)}%</b>` : '<span class="muted">—</span>'}</td></tr>`; }).join('')}
    </tbody></table></div>
    <div class="xs muted">Model median total <b>${s.medTotal}</b> (avg ${esc(B)} ${s.avgAway.toFixed(1)} + ${esc(A)} ${s.avgHome.toFixed(1)}).${L0 == null ? ' No Vegas total posted yet, so the rows are centred on the model.' : ''}</div>`;
  // player props
  const MK = { nba_pts: 'PTS', nba_reb: 'REB', nba_ast: 'AST', nba_3pm: '3PM', nba_pra: 'PRA', nba_stl: 'STL', nba_blk: 'BLK', pass_yds: 'Pass yds', rush_yds: 'Rush yds', rec_yds: 'Rec yds', rec: 'Rec', pass_td: 'Pass TD', nhl_sog: 'SOG', nhl_pts: 'Pts', nhl_ast: 'Ast', nhl_saves: 'Saves' };
  const props = (s.players || []).filter(r => !r.binary && MK[r.market] && r.mean > 0);
  if (!props.length) return tot;
  try { if (!SB.propCacheTried?.[ev.eventId]) { (SB.propCacheTried ||= {})[ev.eventId] = true; sbPropsFromCache(ev, s); } } catch {}
  const mkList = [...new Set(props.map(r => r.market))];
  if (!SB.ouMk || !mkList.includes(SB.ouMk)) SB.ouMk = mkList[0];
  const rowsP = props.filter(r => r.market === SB.ouMk && (!SB.ouTeam || r.team === SB.ouTeam)).map(r => {
    const bk = STORE.propBook[r.id], hasV = bk && bk.line != null, line = hasV ? bk.line : r.fair ?? Math.max(0.5, Math.round(r.mean * 2) / 2 - 0.5);
    const pr = probAtLine(r, line), d = pr.over + pr.under || 1, mo = pr.over / d, vo = hasV && bk.over && bk.under ? devig(bk.over, bk.under) : null;
    return { r, bk, hasV, line, mo, vo, edge: vo == null ? null : mo - vo };
  }).sort((x, y) => (y.edge == null ? -1 : Math.abs(y.edge)) - (x.edge == null ? -1 : Math.abs(x.edge)) || y.r.mean - x.r.mean);
  const nV = props.filter(r => STORE.propBook[r.id]?.line != null).length;
  return `${tot}
    ${OL_SPORTS[ev.sport] && ev.state !== 'post' ? (() => { const age = sbPropAge(ev), fresh = age !== null && age < SB_PROP_TTL, left = fresh ? Math.ceil((SB_PROP_TTL - age) / 60) : 0;
      return `<div class="sb-ldp"><button type="button" class="sb-loadbtn ${fresh ? 'ok' : ''}" id="sbLoadProps">${fresh ? `✓ Vegas lines loaded · good for ${left} more min` : age !== null ? '↻ Refresh Vegas prop lines' : '⬇ Load Vegas prop lines'}</button>
        <span class="xs muted" id="sbPropMsg">${fresh ? `${nV} player lines saved. Reused free until ${new Date(Date.now() + left * 60e3).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : `Tap once for this game's Vegas lines: about ${sbPropMarkets(s).length} API credits (free if anyone loaded it in the last hour). They're then kept for 1 hour.`}</span></div>`; })() : ''}
    <div class="sb-ouh"><b class="sm">Player props</b>
      <div class="sb-chips">${mkList.map(m => `<button type="button" class="btn-soft xs ${m === SB.ouMk ? 'on' : ''}" data-oumk="${m}">${MK[m]}</button>`).join('')}</div>
      <div class="sb-chips">${['', B, A].map(t => `<button type="button" class="btn-soft xs ${(SB.ouTeam || '') === t ? 'on' : ''}" data-outm="${esc(t)}">${t ? esc(t) : 'Both'}</button>`).join('')}</div></div>
    <div class="sb-tbl"><table class="xs mono sb-ou"><thead><tr><th>Player</th><th>Model proj</th><th>Line</th><th>Model over</th><th>Model under</th><th>Vegas O / U</th><th>Vegas over (no-vig)</th><th>Model vs Vegas</th></tr></thead><tbody>
    ${rowsP.map(({ r, bk, hasV, line, mo, vo, edge }) => `<tr><td><span style="color:${r.team === A ? SB_TEAL : SB_CORAL}">${esc(r.team)}</span> ${esc(r.name)}</td><td><b>${r.mean.toFixed(1)}</b></td>
      <td>${line}${hasV ? ' <span class="sb-vtag">VEGAS</span>' : ' <span class="muted">model</span>'}</td><td class="${mo >= 0.5 ? 'g' : ''}">${pct(mo)}</td><td class="${mo < 0.5 ? 'g' : ''}">${pct(1 - mo)}</td>
      <td>${hasV ? `${sbFmtMl(bk.over) || '—'} / ${sbFmtMl(bk.under) || '—'}` : '<span class="muted">not loaded</span>'}</td><td>${vo != null ? pct(vo) : '<span class="muted">—</span>'}</td>
      <td>${edge != null ? `<b style="color:${Math.abs(edge) < 0.02 ? 'var(--muted)' : '#4ade80'}">${edge >= 0 ? 'Over' : 'Under'} +${(Math.abs(edge) * 100).toFixed(1)}%</b>` : '<span class="muted">—</span>'}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="xs muted">Model % = the chance the player goes over or under that line, from his projection. Rows without a Vegas line use the model's own fair line (the book hasn't posted that player). Lines already loaded in the Simulator, Prop Finder or Prop Outliers show up here for free.</div>`;
}
/* ---------- 5. 100-dot "not a sure thing" grid ---------- */
function sbDotsHtml(ev, s) {
  const homeFav = s.pHome >= s.pAway, fav = homeFav ? ev.homeAbbr : ev.awayAbbr, dog = homeFav ? ev.awayAbbr : ev.homeAbbr, dogName = homeFav ? (ev.awayName || ev.awayAbbr) : (ev.homeName || ev.homeAbbr);
  const pd = SPORTS[ev.sport].draws ? s.pDraw : 0;
  let N = Math.round((homeFav ? s.pAway : s.pHome) * 100), D = Math.round(pd * 100); if (N + D > 100) D = 100 - N;
  const F = 100 - N - D;
  const dots = Array.from({ length: 100 }, (_, i) => { const c = i < F ? 'fav' : i < F + D ? 'draw' : 'dog'; return `<i class="sb-dot ${c}" style="animation-delay:${(i * 12)}ms"></i>`; }).join('');
  return `<div class="sb-dotwrap"><div class="sb-dots">${dots}</div>
    <div class="stack" style="gap:.4rem"><div class="sb-big">The other team still wins <span style="color:${SB_CORAL}">${N}</span> times out of 100.</div>
      <div class="xs muted"><span class="sb-key fav"></span> ${esc(fav)} wins (${F}) ${D ? `· <span class="sb-key draw"></span> draw (${D}) ` : ''}· <span class="sb-key dog"></span> ${esc(dogName)} wins (${N})</div>
      <div class="xs muted">Even a ${Math.round((100 - N - D))}% favourite loses about ${N === 1 ? 'one game' : `${N} games`} in every hundred. A single result can't prove the model right or wrong; only a long run of them can (see below).</div></div></div>`;
}

/* ---------- 6. model vs reality ---------- */
function sbPaintLog() {
  const host = $('sbLog'); if (!host) return;
  const rows = PRED.list.filter(r => r.mkt === 'ml' && (SB.logAll || r.sport === APP.sport) && (r.y === 0 || r.y === 1 || r.res === 'push'))
    .sort((a, b) => new Date(a.start) - new Date(b.start));
  if (!rows.length) { host.innerHTML = `<div class="xs muted">No graded ${SB.logAll ? '' : APP.sport + ' '}games yet. The model logs its pick for every game it simulates before tip-off, and each one is graded here once the final score is in, misses included.</div>`; return; }
  let hit = 0, n = 0, errSum = 0, errN = 0; const run = [];
  const parsed = rows.map(r => {
    const draws = SPORTS[r.sport]?.draws, pA = r.pd != null ? 1 - r.p - r.pd : 1 - r.p;
    const pick = draws && r.pd != null && r.pd > r.p && r.pd > pA ? 'draw' : r.p >= pA ? 'home' : 'away';
    const [aa, hh] = String(r.act || '').split('-').map(Number), haveAct = Number.isFinite(aa) && Number.isFinite(hh);
    const actual = !haveAct ? null : hh > aa ? 'home' : aa > hh ? 'away' : 'draw';
    const ok = actual === null ? (pick === 'home' ? r.y === 1 : pick === 'away' ? r.y === 0 : null) : pick === actual;
    if (ok !== null) { n++; if (ok) hit++; run.push(hit / n); }
    if (haveAct && Array.isArray(r.proj)) { errSum += Math.abs((r.proj[1] - r.proj[0]) - (hh - aa)); errN++; }
    return { r, pick, ok, aa, hh, haveAct, acc: n ? hit / n : null };
  });
  const W = 300, H = 60, pts = run.map((v, i) => `${(run.length < 2 ? W : i / (run.length - 1) * W).toFixed(1)},${(H - v * H).toFixed(1)}`).join(' ');
  const shown = parsed.slice().reverse().slice(0, SB.logN);
  host.innerHTML = `<div class="sb-acc">
      <div><div class="xs muted">Running accuracy (picked the winner)</div><div class="sb-big mono">${n ? pct(hit / n) : '—'}</div><div class="xs muted">${hit}/${n} games${errN ? ` · avg margin miss ${(errSum / errN).toFixed(1)} pts` : ''}</div></div>
      <svg viewBox="0 -4 ${W} ${H + 8}" class="sb-spark" preserveAspectRatio="none"><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="var(--line-2)" stroke-dasharray="3 3"/><polyline points="${pts}" fill="none" stroke="${SB_TEAL}" stroke-width="2"/></svg>
    </div>
    <div class="sb-tbl"><table class="xs"><thead><tr><th>Date</th><th>Game</th><th>Model said</th><th>Projected</th><th>Actual</th><th></th><th>Running</th></tr></thead><tbody>
    ${shown.map(({ r, pick, ok, aa, hh, haveAct, acc }) => {
      const [ab, hb] = String(r.game || '').split(' @ '), pA = r.pd != null ? 1 - r.p - r.pd : 1 - r.p;
      const said = pick === 'draw' ? `Draw ${pct(r.pd, 0)}` : pick === 'home' ? `${esc(hb)} ${pct(r.p, 0)}` : `${esc(ab)} ${pct(pA, 0)}`;
      const proj = Array.isArray(r.proj) ? `${r.proj[0].toFixed(0)}–${r.proj[1].toFixed(0)}` : '—';
      return `<tr class="${ok === false ? 'miss' : ''}"><td class="muted">${new Date(r.start).toLocaleDateString([], { month: 'short', day: 'numeric' })}</td><td>${SB.logAll ? `<span class="muted">${esc(r.sport)}</span> ` : ''}${esc(r.game)}</td><td>${said}</td><td class="mono">${proj}</td><td class="mono">${haveAct ? `${aa}–${hh}` : esc(r.act || '—')}</td><td>${ok === null ? '<span class="muted">push</span>' : ok ? '<b style="color:#4ade80">✓</b>' : '<b style="color:#fb7185">✗ miss</b>'}</td><td class="mono muted">${acc === null ? '—' : pct(acc, 0)}</td></tr>`;
    }).join('')}</tbody></table></div>
    ${parsed.length > SB.logN ? `<button type="button" class="btn-soft xs" id="sbMore">Show more (${parsed.length - SB.logN} older)</button>` : ''}
    <div class="xs muted">Scores are listed away–home. "Model said" is the side the sims favoured before the game, logged automatically and never edited after the result.</div>`;
}

/* =====================================================================
   🧩 SAME-GAME PARLAY (Sim Breakdown): how often a set of legs hits TOGETHER in the model's sims.
   Game legs (winner, spread, total, team totals) are read straight off each sim's final score.
   Player legs keep the model's own % for each leg (the same number Prop Finder shows) and are tied to
   each sim's game with a Gaussian copula: every player stat gets a hidden "how did he do" value that
   leans on his team's score and margin in that sim (SGP_LOAD), plus links between stats (same player,
   QB and his receivers, teammates sharing touches: sgpRho). So "QB over + his WR over + game over"
   hits together more often than three separate coin flips, and "RB rush over + his team trailing" less.
   0 Odds API credits: the only Vegas numbers used are lines already in memory, as the default line to test.
   ===================================================================== */
const SGP = { ev: null, legs: [], pick: 'game', price: '', sug: null, sugKey: '' };
// each stat's lean on [own team's score, own team's margin] in a sim: trailing teams throw more, leading teams run more
const SGP_LOAD = {
  nba_pts: [0.42, 0], nba_reb: [0.18, 0], nba_ast: [0.32, 0], nba_pra: [0.42, 0], nba_pr: [0.4, 0], nba_pa: [0.42, 0], nba_ra: [0.3, 0],
  nba_3pm: [0.3, 0], nba_stl: [0.05, 0], nba_blk: [0.05, 0], nba_20: [0.42, 0], nba_30: [0.42, 0],
  pass_yds: [0.42, -0.3], pass_att: [0.15, -0.45], pass_cmp: [0.3, -0.35], pass_td: [0.55, 0], pass_int: [-0.1, -0.25],
  rush_yds: [0.3, 0.3], rush_att: [0.2, 0.4], rec: [0.25, -0.2], rec_yds: [0.35, -0.2], rush_rec_yds: [0.35, 0], anytime_td: [0.45, 0.05],
  nhl_sog: [0.2, -0.1], nhl_pts: [0.5, 0], nhl_ast: [0.45, 0], nhl_goal: [0.5, 0], nhl_saves: [-0.1, 0.15]
};
// two stats of the same player move together (points and PRA almost one-for-one; yards and catches strongly)
const SGP_SAME = {
  'nba_pra|nba_pts': 0.85, 'nba_pr|nba_pts': 0.9, 'nba_pa|nba_pts': 0.9, 'nba_20|nba_pts': 0.95, 'nba_30|nba_pts': 0.9, 'nba_20|nba_30': 0.8,
  'nba_3pm|nba_pts': 0.6, 'nba_pra|nba_reb': 0.55, 'nba_ast|nba_pra': 0.5, 'nba_pr|nba_reb': 0.5, 'nba_ast|nba_pa': 0.5, 'nba_ast|nba_ra': 0.75,
  'nba_ra|nba_reb': 0.75, 'nba_20|nba_pra': 0.8, 'nba_30|nba_pra': 0.75, 'nba_20|nba_3pm': 0.55, 'nba_30|nba_3pm': 0.5,
  'pass_att|pass_yds': 0.65, 'pass_cmp|pass_yds': 0.8, 'pass_att|pass_cmp': 0.85, 'pass_td|pass_yds': 0.5, 'pass_cmp|pass_td': 0.4,
  'rush_att|rush_yds': 0.75, 'rec|rec_yds': 0.75, 'rec_yds|rush_rec_yds': 0.7, 'rush_rec_yds|rush_yds': 0.7,
  'anytime_td|rush_yds': 0.3, 'anytime_td|rec_yds': 0.3, 'anytime_td|rec': 0.25, 'anytime_td|rush_att': 0.3, 'anytime_td|rush_rec_yds': 0.35,
  'nhl_goal|nhl_pts': 0.7, 'nhl_goal|nhl_sog': 0.4, 'nhl_pts|nhl_sog': 0.35, 'nhl_ast|nhl_pts': 0.7
};
function sgpRho(x, y) {
  if (x.pid === y.pid) return SGP_SAME[[x.market, y.market].sort().join('|')] ?? 0.3;
  if (x.team !== y.team) return 0;
  const qb = l => /^pass_/.test(l.market), rcv = l => l.market === 'rec' || l.market === 'rec_yds' || l.market === 'rush_rec_yds';
  if ((qb(x) && (rcv(y) || y.market === 'anytime_td')) || (qb(y) && (rcv(x) || x.market === 'anytime_td')))
    return x.market === 'pass_int' || y.market === 'pass_int' ? -0.1 : x.market === 'pass_td' || y.market === 'pass_td' ? 0.35 : 0.3;
  if (rcv(x) && rcv(y)) return -0.08;   // one ball: two receivers share the targets
  if ((x.market === 'rush_yds' || x.market === 'rush_att') && (y.market === 'rush_yds' || y.market === 'rush_att')) return -0.15;
  if (x.market === 'anytime_td' && y.market === 'anytime_td') return -0.05;
  if (/^nba_/.test(x.market)) return x.market === 'nba_ast' || y.market === 'nba_ast' ? 0.08 : -0.06;
  return 0;
}
function sgpProbit(p) {   // inverse normal CDF (Acklam), good to ~1e-9
  p = clamp(p, 1e-9, 1 - 1e-9);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
function sgpChol(R) {   // Cholesky; if the hand-set links aren't jointly possible, shrink them until they are
  const k = R.length;
  for (let shrink = 1; shrink > 0.1; shrink *= 0.9) {
    const L = Array.from({ length: k }, () => new Float64Array(k)); let ok = true;
    for (let i = 0; i < k && ok; i++) for (let j = 0; j <= i; j++) {
      let v = i === j ? 1 : R[i][j] * shrink;
      for (let m = 0; m < j; m++) v -= L[i][m] * L[j][m];
      if (i === j) { if (v <= 1e-6) { ok = false; break; } L[i][i] = Math.sqrt(v); } else L[i][j] = v / L[j][j];
    }
    if (ok) return L;
  }
  return R.map((_, i) => { const r = new Float64Array(k); r[i] = 1; return r; });
}
// each team's score and margin in every sim, standardized (computed once per sim run)
function sgpStats(s) {
  if (s._sgp) return s._sgp;
  const n = s.n; let sa = 0, sh = 0, sm = 0;
  for (let i = 0; i < n; i++) { sa += s.simA[i]; sh += s.simH[i]; sm += s.simA[i] - s.simH[i]; }
  const ma = sa / n, mh = sh / n, mm = sm / n; let va = 0, vh = 0, vm = 0, ca = 0, ch = 0;
  for (let i = 0; i < n; i++) { const a = s.simA[i] - ma, h = s.simH[i] - mh, m = s.simA[i] - s.simH[i] - mm; va += a * a; vh += h * h; vm += m * m; ca += a * m; ch += h * -m; }
  const sdA = Math.sqrt(va / n) || 1, sdH = Math.sqrt(vh / n) || 1, sdM = Math.sqrt(vm / n) || 1;
  s._sgp = { ma, mh, mm, sdA, sdH, sdM, rho: { a: ca / n / sdA / sdM, h: ch / n / sdH / sdM } };
  return s._sgp;
}
const sgpSide = (ev, team) => team === ev.awayAbbr ? 'a' : 'h';
// hidden value for each player stat in every sim: u = (team score part) + (team margin part) + linked noise, ~N(0,1)
function sgpLatents(ev, s, rows, n) {
  const st = sgpStats(s), K = rows.length, out = new Float32Array(n * K);
  if (!K) return out;
  const meta = rows.map(r => {
    const side = sgpSide(ev, r.team), [aT, aM] = /QB/.test(r.slot || '') && /^rush_/.test(r.market) ? [0.15, -0.1] : SGP_LOAD[r.market] || [0.3, 0];   // QB runs are scrambles, not clock-killing carries
    const sys = aT * aT + aM * aM + 2 * aT * aM * st.rho[side];
    return { side, aT, aM, res: Math.sqrt(Math.max(0.05, 1 - sys)), pid: r.playerId, team: r.team, market: r.market };
  });
  const R = meta.map((x, i) => meta.map((y, j) => i === j ? 1 : sgpRho(x, y))), L = sgpChol(R);
  const rng = mulberry32(hashStr(`${ev.eventId}|sgp|${rows.map(r => r.id).sort().join(',')}`)), z = new Float64Array(K);
  let spare = null; const gauss = () => { if (spare !== null) { const v = spare; spare = null; return v; } const u1 = Math.max(1e-12, rng()), u2 = rng(), r = Math.sqrt(-2 * Math.log(u1)); spare = r * Math.sin(2 * Math.PI * u2); return r * Math.cos(2 * Math.PI * u2); };
  for (let i = 0; i < n; i++) {
    const zA = (s.simA[i] - st.ma) / st.sdA, zH = (s.simH[i] - st.mh) / st.sdH, zM = (s.simA[i] - s.simH[i] - st.mm) / st.sdM;
    for (let k = 0; k < K; k++) z[k] = gauss();
    for (let k = 0; k < K; k++) {
      let e = 0; const Lk = L[k]; for (let m = 0; m <= k; m++) e += Lk[m] * z[m];
      const x = meta[k], zT = x.side === 'a' ? zA : zH, zMs = x.side === 'a' ? zM : -zM;
      out[i * K + k] = x.aT * zT + x.aM * zMs + x.res * e;
    }
  }
  return out;
}
// legs: { k:'ml'|'sp'|'tot'|'tt'|'pl', side, ou:'o'|'u'|'y', line, id }
function sgpDefaults(ev, s) {
  const V = sbVegas(ev), half = x => Math.floor(x) + 0.5;
  const hSp = V?.spread != null ? V.spread : 0.5 - Math.round(s.medMargin ?? (s.avgHome - s.avgAway));
  return { hSp, tot: V?.total != null ? V.total : half(s.medTotal), ttA: half(s.avgAway), ttH: half(s.avgHome), vSp: V?.spread != null, vTot: V?.total != null };
}
const sgpPlayerLine = r => STORE.propBook?.[r.id]?.line ?? r.fair ?? Math.max(0.5, Math.round(r.mean * 2) / 2 - 0.5);
const sgpFmtLine = x => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x);
function sgpLabel(ev, s, l) {
  const ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  if (l.k === 'ml') return `${ab(l.side)} to win`;
  if (l.k === 'sp') return `${ab(l.side)} ${l.line === 0 ? 'pick' : sgpFmtLine(l.line)}`;
  if (l.k === 'tot') return `Game ${l.ou === 'o' ? 'over' : 'under'} ${l.line}`;
  if (l.k === 'tt') return `${ab(l.side)} team total ${l.ou === 'o' ? 'over' : 'under'} ${l.line}`;
  const r = (s.players || []).find(x => x.id === l.id); if (!r) return 'Player leg';
  return r.binary ? `${r.name} ${r.label}` : `${r.name} ${r.label.toLowerCase()} ${l.ou === 'o' ? 'over' : 'under'} ${l.line}`;
}
// every sim's result per leg: 1 hit, 0 push, -1 miss
function sgpEval(ev, s, legs, n) {
  const rows = new Map((s.players || []).map(r => [r.id, r]));
  const plRows = [...new Map(legs.filter(l => l.k === 'pl' && rows.has(l.id)).map(l => [l.id, rows.get(l.id)])).values()];
  const U = sgpLatents(ev, s, plRows, n), K = plRows.length, idx = new Map(plRows.map((r, k) => [r.id, k]));
  const res = legs.map(() => new Int8Array(n));
  legs.forEach((l, j) => {
    const out = res[j];
    if (l.k === 'pl') {
      const r = rows.get(l.id), k = idx.get(l.id); if (!r) return;
      let hiT, loT;
      if (r.binary) { hiT = sgpProbit(1 - r.prob); loT = hiT; }
      else { const p = probAtLine(r, l.line); hiT = sgpProbit(1 - p.over); loT = sgpProbit(p.under); }
      for (let i = 0; i < n; i++) {
        const u = U[i * K + k];
        out[i] = l.ou === 'u' ? (u < loT ? 1 : u > hiT ? -1 : 0) : (u > hiT ? 1 : u < loT ? -1 : 0);
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      const a = s.simA[i], h = s.simH[i], me = l.side === 'a' ? a : h, op = l.side === 'a' ? h : a;
      let d;
      if (l.k === 'ml') d = me > op ? 1 : -1;
      else if (l.k === 'sp') d = me + l.line - op;
      else if (l.k === 'tot') d = l.ou === 'o' ? a + h - l.line : l.line - a - h;
      else d = l.ou === 'o' ? me - l.line : l.line - me;
      out[i] = d > 0 ? 1 : d < 0 ? -1 : 0;
    }
  });
  return res;
}
function sgpRun(ev, s, legs) {
  const n = s.n, res = sgpEval(ev, s, legs, n);
  let win = 0, push = 0; const legHit = legs.map(() => 0);
  for (let i = 0; i < n; i++) {
    let lose = false, any = false;
    for (let j = 0; j < legs.length; j++) { const v = res[j][i]; if (v === 1) { legHit[j]++; any = true; } else if (v === -1) lose = true; }
    if (!lose) { if (any) win++; else push++; }
  }
  const legP = legHit.map(x => x / n), indep = legP.reduce((a, p) => a * p, 1);
  return { n, win, push, p: win / n, pPush: push / n, legP, indep, lift: indep > 0 ? (win / n) / indep : null };
}
// candidate legs for the "combos the sims like" search: sides, total, and each team's main player stats
function sgpCandidates(ev, s) {
  const D = sgpDefaults(ev, s), out = [
    { k: 'ml', side: 'a' }, { k: 'ml', side: 'h' }, { k: 'sp', side: 'a', line: -D.hSp }, { k: 'sp', side: 'h', line: D.hSp },
    { k: 'tot', ou: 'o', line: D.tot }, { k: 'tot', ou: 'u', line: D.tot }];
  const MAIN = ev.sport === 'NBA' ? ['nba_pts', 'nba_reb', 'nba_ast', 'nba_pra', 'nba_3pm'] : ev.sport === 'NFL' ? ['pass_yds', 'rush_yds', 'rec_yds', 'rec', 'anytime_td'] : null;
  if (MAIN) for (const team of [ev.awayAbbr, ev.homeAbbr]) {
    const rows = (s.players || []).filter(r => r.team === team && MAIN.includes(r.market) && r.status !== 'out' && !(/QB/.test(r.slot || '') && r.market === 'rush_yds'));
    const top = [...new Set(rows.filter(r => r.market === MAIN[0] || r.market === 'rush_yds' || r.market === 'rec_yds').sort((x, y) => (y.mean || y.prob * 100) - (x.mean || x.prob * 100)).map(r => r.playerId))].slice(0, ev.sport === 'NBA' ? 4 : 5);
    for (const r of rows.filter(r => top.includes(r.playerId))) {
      if (r.binary) { if (r.prob >= 0.2) out.push({ k: 'pl', id: r.id, ou: 'y' }); continue; }
      const line = sgpPlayerLine(r); out.push({ k: 'pl', id: r.id, ou: 'o', line }, { k: 'pl', id: r.id, ou: 'u', line });
    }
  }
  return out;
}
function sgpSuggest(ev, s) {
  const key = `${SB.key}|${Object.keys(STORE.propBook || {}).length}`;
  if (SGP.sug && SGP.sugKey === key) return SGP.sug;
  const C = sgpCandidates(ev, s), n = Math.min(s.n, 10000), R = sgpEval(ev, s, C, n), P = R.map(r => { let h = 0; for (let i = 0; i < n; i++) if (r[i] === 1) h++; return h / n; });
  const pidOf = l => l.k === 'pl' ? (s.players || []).find(r => r.id === l.id)?.playerId : null;
  const same = (x, y) => x.k === 'pl' && y.k === 'pl' ? pidOf(x) === pidOf(y) : x.k !== 'pl' && y.k !== 'pl' && (x.k === y.k || (x.k !== 'tot' && y.k !== 'tot'));   // skip pairs that are obvious (same player's stats) or overlap (a side's win + its spread)
  const pairs = [];
  for (let x = 0; x < C.length; x++) for (let y = x + 1; y < C.length; y++) {
    if (same(C[x], C[y]) || P[x] < 0.3 || P[y] < 0.3) continue;
    let both = 0; const rx = R[x], ry = R[y]; for (let i = 0; i < n; i++) if (rx[i] === 1 && ry[i] === 1) both++;
    const p = both / n, lift = p / (P[x] * P[y]);
    if (p >= 0.2 && lift >= 1.08) pairs.push({ legs: [C[x], C[y]], p, lift });
  }
  pairs.sort((a, b) => b.lift * Math.sqrt(b.p) - a.lift * Math.sqrt(a.p));
  const used = new Map(), pick = [];   // spread the list out: no leg in more than two suggestions
  for (const q of pairs) { const ks = q.legs.map(l => JSON.stringify(l)); if (ks.some(k => (used.get(k) || 0) >= 2)) continue; ks.forEach(k => used.set(k, (used.get(k) || 0) + 1)); pick.push(q); if (pick.length >= 6) break; }
  SGP.sug = pick; SGP.sugKey = key;
  return pick;
}
const sgpAm = o => o > 0 ? `+${o}` : String(o);
function sgpHtml(ev, s) {
  if (SGP.ev !== ev.eventId) { SGP.ev = ev.eventId; SGP.legs = []; SGP.pick = 'game'; SGP.sug = null; }
  const D = sgpDefaults(ev, s), A = ev.awayAbbr, H = ev.homeAbbr, players = new Map();
  for (const r of s.players || []) if (r.status !== 'out' && (r.binary ? r.prob >= 0.03 : r.mean > 0)) { if (!players.has(r.playerId)) players.set(r.playerId, { name: r.name, team: r.team, slot: r.slot, rows: [] }); players.get(r.playerId).rows.push(r); }
  const opt = (v, t) => `<option value="${esc(v)}" ${SGP.pick === v ? 'selected' : ''}>${esc(t)}</option>`;
  const grp = team => [...players.entries()].filter(([, p]) => p.team === team).map(([id, p]) => opt('p:' + id, `${p.name}${p.slot ? ` · ${String(p.slot).replace(/\d$/, '')}` : ''}`)).join('');
  const chip = (l, t) => `<button type="button" class="btn-soft xs" data-sgpadd='${esc(JSON.stringify(l))}'>${t}</button>`;
  let chips = '';
  if (SGP.pick === 'game') {
    chips = [chip({ k: 'ml', side: 'a' }, `${esc(A)} win`), chip({ k: 'ml', side: 'h' }, `${esc(H)} win`),
      chip({ k: 'sp', side: 'a', line: -D.hSp }, `${esc(A)} ${sgpFmtLine(-D.hSp)}`), chip({ k: 'sp', side: 'h', line: D.hSp }, `${esc(H)} ${sgpFmtLine(D.hSp)}`),
      chip({ k: 'tot', ou: 'o', line: D.tot }, `Over ${D.tot}`), chip({ k: 'tot', ou: 'u', line: D.tot }, `Under ${D.tot}`),
      chip({ k: 'tt', side: 'a', ou: 'o', line: D.ttA }, `${esc(A)} o${D.ttA}`), chip({ k: 'tt', side: 'a', ou: 'u', line: D.ttA }, `${esc(A)} u${D.ttA}`),
      chip({ k: 'tt', side: 'h', ou: 'o', line: D.ttH }, `${esc(H)} o${D.ttH}`), chip({ k: 'tt', side: 'h', ou: 'u', line: D.ttH }, `${esc(H)} u${D.ttH}`)].join('');
  } else {
    const p = players.get(SGP.pick.slice(2));
    chips = p ? p.rows.map(r => {
      if (r.binary) return chip({ k: 'pl', id: r.id, ou: 'y' }, `${esc(r.label)} <span class="muted">${pct(r.prob, 0)}</span>`);
      const L = sgpPlayerLine(r), v = STORE.propBook?.[r.id]?.line != null;
      return chip({ k: 'pl', id: r.id, ou: 'o', line: L }, `${esc(r.label)} o${L}${v ? ' <span class="sb-vtag">VEGAS</span>' : ''}`) + chip({ k: 'pl', id: r.id, ou: 'u', line: L }, `u${L}`);
    }).join('') : '';
  }
  const legs = SGP.legs, out = legs.length ? sgpRun(ev, s, legs) : null;
  const legRows = legs.map((l, j) => `<div class="sgp-leg"><span class="sgp-ln">${j + 1}</span><span class="sgp-lt">${esc(sgpLabel(ev, s, l))}</span>
      ${l.k === 'ml' || l.ou === 'y' ? '' : `<input type="number" step="0.5" class="sgp-li mono" data-sgpline="${j}" value="${l.line}" aria-label="Line">`}
      <span class="mono sgp-lp">${pct(out.legP[j], 0)}</span><button type="button" class="sgp-x" data-sgpdel="${j}" aria-label="Remove leg">✕</button></div>`).join('');
  let result = '';
  if (out && legs.length >= 2) {
    const fair = out.p > 0 ? toAmerican(out.p) : null, lift = out.lift, pr = +SGP.price, ev$ = pr && out.p > 0 ? out.p * payout(pr) - (1 - out.p - out.pPush) : null;
    const tone = lift == null ? '' : lift >= 1.1 ? 'green' : lift <= 0.9 ? 'rose' : 'muted';
    result = `<div class="sgp-res">
        <div><div class="xs muted">All ${legs.length} legs hit</div><div class="sgp-big mono">${pct(out.p, 1)}</div><div class="xs muted">${out.win.toLocaleString()} of ${out.n.toLocaleString()} sims</div></div>
        <div><div class="xs muted">Fair odds</div><div class="sgp-big mono">${fair == null ? '—' : sgpAm(fair)}</div><div class="xs muted">break-even price</div></div>
        <div><div class="xs muted">If unrelated</div><div class="sgp-big mono muted">${pct(out.indep, 1)}</div><div class="xs ${tone} b">${lift == null ? '' : lift >= 1.02 ? `×${lift.toFixed(2)}: these legs help each other` : lift <= 0.98 ? `×${lift.toFixed(2)}: these legs work against each other` : 'about independent'}</div></div>
      </div>
      <div class="sgp-price"><label class="xs muted" for="sgpPrice">Your book's price for this parlay</label><input id="sgpPrice" class="mono" inputmode="numeric" placeholder="+450" value="${esc(SGP.price)}">
        <span class="xs">${ev$ == null ? '<span class="muted">Type the price to see the model\'s edge (nothing is fetched).</span>' : `<b class="${ev$ > 0 ? 'green' : 'rose'}">${ev$ >= 0 ? '+' : '−'}${Math.abs(ev$ * 100).toFixed(1)}% expected return</b> <span class="muted">per $1, by the model</span>`}</span></div>
      ${out.pPush > 0.004 ? `<div class="xs muted">Pushes in ${pct(out.pPush, 1)} of sims (a leg landed exactly on a whole-number line); those count as neither a hit nor a miss here.</div>` : ''}`;
  } else if (out) result = `<div class="xs muted">This leg hits in <b>${pct(out.p, 1)}</b> of sims. Add another leg to see how they hit together.</div>`;
  const sug = SGP.sugOpen ? sgpSuggest(ev, s) : null;
  return `<div class="sgp-pick"><select id="sgpPick" aria-label="Leg type">${opt('game', 'Game lines')}<optgroup label="${esc(A)}">${grp(A)}</optgroup><optgroup label="${esc(H)}">${grp(H)}</optgroup></select>
      <div class="sb-chips sgp-chips">${chips || '<span class="xs muted">No player projections for this game yet.</span>'}</div></div>
    ${legs.length ? `<div class="sgp-legs">${legRows}</div>${result}<button type="button" class="btn-soft xs" id="sgpClear">Clear legs</button>` : '<div class="xs muted">Tap a game line or pick a player to add legs. Lines default to Vegas when it\'s already loaded (free), otherwise the model\'s own line; you can edit any line.</div>'}
    <div class="sgp-sug"><button type="button" class="btn-soft xs ${SGP.sugOpen ? 'on' : ''}" id="sgpSug">🔎 Combos the sims like</button>
      ${sug ? (sug.length ? `<div class="sgp-sugl">${sug.map(q => `<button type="button" class="sgp-sq" data-sgpset='${esc(JSON.stringify(q.legs))}'><span>${q.legs.map(l => esc(sgpLabel(ev, s, l))).join(' <b>+</b> ')}</span><span class="mono"><b>${pct(q.p, 0)}</b> <span class="green">×${q.lift.toFixed(2)}</span></span></button>`).join('')}</div>
        <div class="xs muted">Two-leg pairs that hit together noticeably more often than if they were unrelated (×1.00), from ${Math.min(s.n, 10000).toLocaleString()} sims. Tap one to load it.</div>` : '<div class="xs muted">No pair stands out in this game.</div>') : ''}</div>
    <div class="xs muted">Game legs are read off each sim's final score. Each player leg keeps the model's own % and is tied to the sim's game: his team scoring a lot lifts his stats, a team that's behind throws more and runs less, a QB's yards move with his receivers'. No odds are fetched here.</div>`;
}
function sgpPaint() { const ev = sbEvent(); if (ev && SB.sim && $('sgpBox')) $('sgpBox').innerHTML = sgpHtml(ev, SB.sim); }
function sgpAddLeg(l) {
  // a new leg replaces one on the same bet (same player stat, or the same game market and side)
  const k = x => x.k === 'pl' ? 'pl:' + x.id : x.k === 'tot' ? 'tot' : `${x.k}:${x.side}`;
  SGP.legs = SGP.legs.filter(x => k(x) !== k(l));
  if (l.k === 'ml' || l.k === 'sp') SGP.legs = SGP.legs.filter(x => !((x.k === 'ml' || x.k === 'sp') && x.side !== l.side && x.k === l.k));
  if (SGP.legs.length >= 8) return;
  SGP.legs.push(l);
}

/* =====================================================================
   🎬 EXPORT CLIP (Sim Breakdown): a 9:16 video of this game for TikTok / Reels / Shorts, drawn on a canvas and recorded
   in the browser (MediaRecorder). Hook → what the model says → every sim → the most typical sim played out → final card.
   Uses only the sims already on screen: no server, no Odds API. The ESPN line, if any, is shown next to the model only.
   ===================================================================== */
const CLIP = { busy: false, rec: null, raf: 0 };
const CLIP_W = 1080, CLIP_H = 1920, CLIP_FONT = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
const CLIP_T = { hook: 3.6, model: 5.6, dist: 4.4, game: 15, final: 6.4 };
// a team color that reads on a dark background (ESPN colors, else the app's coral / teal)
function clipColor(cols, fb) {
  for (const c of cols || []) { const h = String(c).replace('#', ''); if (!/^[0-9a-f]{6}$/i.test(h)) continue;
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > 70 && !(r > 225 && g > 225 && b > 225)) return '#' + h; }
  return fb;
}
// the "most typical" sim: each team at its median score, the model's favourite winning; else the closest one
function clipTypical(s) {
  const n = s.n, med = arr => { const c = Int16Array.from(arr).sort(); return c[Math.floor(n / 2)]; }, mA = med(s.simA), mH = med(s.simH), favH = s.pHome >= s.pAway;
  let best = 0, bd = 1e9;
  for (let i = 0; i < n; i++) { const a = s.simA[i], h = s.simH[i], d = Math.abs(a - mA) + Math.abs(h - mH) + ((h > a) === favH && a !== h ? 0 : 3); if (d < bd) { bd = d; best = i; if (!d) break; } }
  return best;
}
const clipStrip = h => String(h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// timeline of the typical game: scoring plays (and NFL/NBA play text), scaled to [0,1]
// NBA box score for the clip: every counting stat (incl. 3PA, FT, turnovers) credited play by play, and minutes from
// who was on the floor (sbNbaFive) through the game, so team minutes add up to 5 × game length
function clipCredit(box, x) {
  const B = p => box[p.id] || (box[p.id] = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 });
  if (x.kind === 'make') { const q = B(x.shooter); q.pts += x.pts + (x.and1 ? 1 : 0); q.fgm++; q.fga++; if (x.pts === 3) { q.tpm++; q.tpa++; } if (x.and1) { q.ftm++; q.fta++; }
    if (x.ast) B(x.ast).ast++; if (x.putback) { B(x.firstMiss).fga++; q.reb++; } return [x.shooter, x.ast, x.firstMiss]; }
  if (x.kind === 'ft') { const q = B(x.shooter); q.pts += x.pts; q.ftm += x.pts; q.fta += x.of || 2; if (x.reb) B(x.reb.by).reb++; return [x.shooter, x.reb?.by]; }
  if (x.kind === 'miss') { const q = B(x.shooter); q.fga++; if (x.three) q.tpa++; if (x.blk) B(x.blk).blk++; if (x.oreb) { B(x.oreb).reb++; B(x.second).fga++; } if (x.reb) B(x.reb.by).reb++; return [x.shooter, x.blk, x.oreb, x.second, x.reb?.by]; }
  if (x.kind === 'to') { B(x.lost).to++; if (x.stl) B(x.stl).stl++; return [x.lost, x.stl]; }
  return [];
}
function clipNbaBox(ev, T, sc) {
  const per = sc.per, min = {}, steps = per.n * 400, dt = per.n / steps;
  for (let i = 0; i < steps; i++) { const t = (i + 0.5) * dt; for (const sd of ['a', 'h']) for (const p of sbNbaFive(T[sd], t)) min[p.id] = (min[p.id] || 0) + dt * per.len; }
  const final = {}; for (const x of sc.plays) clipCredit(final, x);
  return { T, plays: sc.plays, text: sc.plays.map(x => clipStrip(sbNbaText(x, ev, per))), min, final };
}
function clipScript(ev, s, idx) {
  const A = s.simA[idx], H = s.simH[idx], seed = (hashStr(ev.eventId) + idx * 7919) >>> 0, out = { A, H, items: [], per: SB_PERIODS(ev.sport), line: null };
  const ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  try {
    if (ev.sport === 'NFL' || ev.sport === 'CFB') { const T = sbNflTeams(ev, s); if (T) { const sc = sbNflScript(ev, A, H, seed, T); out.per = sc.per; out.line = sc.line;
      const sideOf = p => p.kind === 'safetypts' ? p.side : p.side;
      for (const p of sc.plays) { const big = p.td || p.kind === 'fg' || p.kind === 'int' || p.kind === 'fum' || p.kind === 'downs' || p.kind === 'safetypts' || ((p.kind === 'pass' || p.kind === 'run') && p.gain >= 20);
        if (!big && !p.pts) continue;
        out.items.push({ t: p.t / sc.per.n, side: sideOf(p), pts: p.pts || 0, text: clipStrip(sbNflText(p, ev)), banner: p.td ? 'TOUCHDOWN' : p.kind === 'fg' ? 'FIELD GOAL' : p.kind === 'int' ? 'INTERCEPTED' : p.kind === 'fum' ? 'FUMBLE' : p.kind === 'downs' ? 'STOPPED' : p.kind === 'safetypts' ? 'SAFETY' : null,
          turn: p.kind === 'int' || p.kind === 'fum' || p.kind === 'downs' }); } } }
    else if (ev.sport === 'NBA' || ev.sport === 'CBB') { const T = sbNbaTeams(ev, s); if (T) { const sc = sbNbaScript(ev, s, A, H, seed, T); out.per = sc.per; out.line = sc.line;
      for (const x of sc.plays) { if (x.kind !== 'make' && x.kind !== 'ft') continue; out.items.push({ t: x.t / sc.per.n, side: x.side, pts: x.pts + (x.and1 ? 1 : 0), text: clipStrip(sbNbaText(x, ev, sc.per)), banner: null }); }
      out.nba = clipNbaBox(ev, T, sc); } }
  } catch {}
  { let a = 0, h = 0; for (const it of out.items) { if (it.side === 'a') a += it.pts; else h += it.pts; } if (a !== A || h !== H) { out.items = []; out.nba = null; } }   // the clip must land exactly on the sim's final score
  if (!out.items.length) {
    const sc = sbGameScript(ev, A, H, seed); out.per = sc.per; out.line = sc.line;
    const word = ev.sport === 'NHL' || isSoc(ev.sport) ? 'GOAL' : ev.sport === 'MLB' ? (v => v > 1 ? `${v} RUNS SCORE` : 'RUN SCORES') : 'SCORE';
    for (const p of sc.plays) out.items.push({ t: p.t / sc.per.n, side: p.side, pts: p.v, text: `${ab(p.side)} ${typeof word === 'function' ? word(p.v).toLowerCase() : word.toLowerCase()}`, banner: ev.sport === 'NHL' || isSoc(ev.sport) ? 'GOAL' : null });
  }
  return out;
}
function clipData(ev, s) {
  const idx = clipTypical(s), sc = clipScript(ev, s, idx), V = sbVegas(ev);
  const colA = clipColor(ev.awayColors, SB_CORAL), colH = clipColor(ev.homeColors, SB_TEAL);
  const mar = s.mar || Int16Array.from({ length: s.n }, (_, i) => s.simH[i] - s.simA[i]);
  // what the model says about players: NFL first TD (all sims), NBA top projected scorers, else none
  let stars = [];
  try {
    if (ev.sport === 'NFL' || ev.sport === 'CFB') { const T = sbNflTeams(ev, s), R = T ? sbNflFirstTdAll(ev, s, T) : null; if (R) stars = { title: 'FIRST TOUCHDOWN SCORER', rows: R.rows.slice(0, 3).map(x => [x.p.name, x.side === 'a' ? ev.awayAbbr : ev.homeAbbr, pct(x.n / R.n, 1)]) }; }
    else if (ev.sport === 'NBA' || ev.sport === 'CBB') { const r = (s.players || []).filter(x => x.market === 'nba_pts' && x.status !== 'out').sort((a, b) => b.mean - a.mean).slice(0, 3); if (r.length) stars = { title: 'TOP PROJECTED SCORERS', rows: r.map(x => [x.name, x.team, `${x.mean.toFixed(1)} pts`]) }; }
  } catch {}
  const times = { ...CLIP_T, ...(sc.nba ? { game: 18, final: 5, box: 8 } : { box: 0 }) };   // NBA: longer game (live box) + a full box-score page
  return { ev, s, idx, sc, V, colA, colH, mar, stars, times };
}
function clipDraw(X, D, t) {
  const { ev, s, sc } = D, W = CLIP_W, H = CLIP_H, F = CLIP_FONT, A = ev.awayAbbr, Hm = ev.homeAbbr, cA = D.colA, cH = D.colH;
  const clamp01 = u => Math.max(0, Math.min(1, u)), eo = u => 1 - Math.pow(1 - clamp01(u), 3);
  const rr = (x, y, w, h, r) => { X.beginPath(); X.moveTo(x + r, y); X.arcTo(x + w, y, x + w, y + h, r); X.arcTo(x + w, y + h, x, y + h, r); X.arcTo(x, y + h, x, y, r); X.arcTo(x, y, x + w, y, r); X.closePath(); };
  const txt = (str, x, y, size, weight = 700, color = '#f1f5f9', align = 'left', maxW = 0) => { let sz = size; X.font = `${weight} ${sz}px ${F}`; if (maxW) while (sz > 12 && X.measureText(str).width > maxW) { sz -= 2; X.font = `${weight} ${sz}px ${F}`; } X.fillStyle = color; X.textAlign = align; X.textBaseline = 'alphabetic'; X.fillText(str, x, y); };
  const card = (x, y, w, h) => { rr(x, y, w, h, 26); X.fillStyle = 'rgba(15,23,42,.82)'; X.fill(); X.strokeStyle = 'rgba(148,163,184,.18)'; X.lineWidth = 2; X.stroke(); };
  // background
  const g = X.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1222'); g.addColorStop(1, '#05070d'); X.fillStyle = g; X.fillRect(0, 0, W, H);
  const glow = (x, y, r, c) => { const rg = X.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c + '33'); rg.addColorStop(1, c + '00'); X.fillStyle = rg; X.fillRect(0, 0, W, H); };
  glow(120, 260, 700, cA); glow(960, 1500, 760, cH);
  // brand + footer
  if (CLIP.logo?.complete && CLIP.logo.naturalWidth) X.drawImage(CLIP.logo, 46, 46, 64, 64);
  txt('ModelCitizen', 124, 92, 34, 800); txt(`${ev.sport} · ${s.n.toLocaleString()} SIMS`, W - 46, 92, 26, 700, '#94a3b8', 'right');
  txt('Simulation by ModelCitizenApp · analytics, not betting advice', W / 2, H - 34, 22, 600, '#64748b', 'center');
  const TT = D.times || CLIP_T, T0 = TT.hook, T1 = T0 + TT.model, T2 = T1 + TT.dist, T3 = T2 + TT.game, T4 = T3 + TT.final, fav = s.pHome >= s.pAway ? { ab: Hm, p: s.pHome, c: cH } : { ab: A, p: s.pAway, c: cA };
  const when = ev.start ? new Date(ev.start).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  if (t < T0) {   // ---- hook
    const u = t / T0, k = eo(u * 1.6);
    X.globalAlpha = k; txt(when.toUpperCase(), W / 2, 330, 30, 800, '#facc15', 'center');
    txt('We simulated', W / 2, 520, 78, 900, '#f8fafc', 'center');
    txt(ev.awayName || A, W / 2, 680, 70, 900, cA, 'center', W - 120); txt('@', W / 2, 770, 50, 800, '#94a3b8', 'center'); txt(ev.homeName || Hm, W / 2, 880, 70, 900, cH, 'center', W - 120);
    const cnt = Math.round(s.n * eo(clamp01((t - 0.5) / (T0 - 1.1))));
    txt(cnt.toLocaleString(), W / 2, 1150, 190, 900, '#34d399', 'center'); txt('TIMES', W / 2, 1240, 52, 900, '#f8fafc', 'center');
    // flicker of real sim scores
    for (let j = 0; j < 6; j++) { const i = (Math.floor(t * 9) * 7 + j * 3517) % s.n; txt(`${A} ${s.simA[i]} – ${s.simH[i]} ${Hm}`, 200 + (j % 3) * 340, 1400 + Math.floor(j / 3) * 60, 30, 700, '#64748b', 'center'); }
    X.globalAlpha = 1; return;
  }
  if (t < T1) {   // ---- what the model says
    const u = t - T0, k = eo(u / 0.6); X.globalAlpha = k;
    txt('WHAT THE MODEL SAYS', W / 2, 240, 30, 900, '#34d399', 'center');
    card(60, 290, W - 120, 300); txt('WIN CHANCE', W / 2, 350, 26, 800, '#94a3b8', 'center');
    const pa = s.pAway, ph = s.pHome, bw = W - 200, fill = eo(clamp01((u - 0.3) / 1.2));
    rr(100, 390, bw, 90, 20); X.fillStyle = 'rgba(148,163,184,.15)'; X.fill();
    X.save(); rr(100, 390, bw, 90, 20); X.clip(); X.fillStyle = cA; X.fillRect(100, 390, bw * pa * fill, 90); X.fillStyle = cH; X.fillRect(100 + bw - bw * ph * fill, 390, bw * ph * fill, 90); X.restore();
    txt(`${A} ${pct(pa * fill, 1)}`, 130, 450, 40, 900, '#fff'); txt(`${pct(ph * fill, 1)} ${Hm}`, W - 130, 450, 40, 900, '#fff', 'right');
    txt(`${fav.ab} wins in ${Math.round(fav.p * s.n).toLocaleString()} of ${s.n.toLocaleString()} sims`, W / 2, 550, 30, 700, '#cbd5e1', 'center');
    card(60, 630, W - 120, 260); txt('AVERAGE SCORE', W / 2, 690, 26, 800, '#94a3b8', 'center');
    txt(`${A} ${s.avgAway.toFixed(1)}`, W / 2 - 40, 800, 80, 900, cA, 'right'); txt('–', W / 2, 800, 60, 700, '#64748b', 'center'); txt(`${s.avgHome.toFixed(1)} ${Hm}`, W / 2 + 40, 800, 80, 900, cH);
    const mSp = s.avgHome - s.avgAway, mTot = s.avgAway + s.avgHome;
    txt(`Model: ${mSp >= 0 ? Hm : A} by ${Math.abs(mSp).toFixed(1)} · total ${mTot.toFixed(1)}`, W / 2, 860, 30, 700, '#cbd5e1', 'center');
    let y = 930;
    if (D.V && (D.V.spread != null || D.V.total != null)) { card(60, y, W - 120, 130); txt('FOR COMPARISON · VEGAS', W / 2, y + 50, 24, 800, '#94a3b8', 'center');
      txt(`${D.V.spread != null ? sbFmtSpread(ev, D.V.spread) : ''}${D.V.spread != null && D.V.total != null ? '  ·  ' : ''}${D.V.total != null ? `total ${D.V.total}` : ''}`, W / 2, y + 102, 38, 800, '#e2e8f0', 'center'); y += 160; }
    if (D.stars?.rows?.length) { card(60, y, W - 120, 90 + D.stars.rows.length * 70); txt(D.stars.title, W / 2, y + 52, 26, 800, '#94a3b8', 'center');
      D.stars.rows.forEach((r, i) => { const yy = y + 120 + i * 70, kk = eo(clamp01((u - 1 - i * 0.35) / 0.5)); X.globalAlpha = k * kk;
        txt(`${i + 1}. ${r[0]}`, 110, yy, 38, 800, '#f8fafc', 'left', 560); txt(r[1], 760, yy, 30, 800, r[1] === A ? cA : cH, 'center'); txt(r[2], W - 110, yy, 38, 900, '#34d399', 'right'); }); X.globalAlpha = k; }
    X.globalAlpha = 1; return;
  }
  if (t < T2) {   // ---- every sim, by final margin
    const u = t - T1, k = eo(u / 0.5); X.globalAlpha = k;
    txt('EVERY SIM, BY FINAL MARGIN', W / 2, 260, 34, 900, '#f8fafc', 'center');
    const ms = s.marSorted || Int16Array.from(D.mar).sort(), lo = Math.min(-1, ms[Math.floor(s.n * 0.01)]), hi = Math.max(1, ms[Math.floor(s.n * 0.99)]);   // middle 98% of sims (no fake spike at the edges)
    const bins = new Array(hi - lo + 1).fill(0), shown = Math.floor(s.n * eo(clamp01(u / 2.6)));
    for (let i = 0; i < shown; i++) { const m = D.mar[i]; if (m >= lo && m <= hi) bins[m - lo]++; }
    const full = new Array(hi - lo + 1).fill(0); for (let i = 0; i < s.n; i++) { const m = D.mar[i]; if (m >= lo && m <= hi) full[m - lo]++; }
    const mx = Math.max(...full), x0 = 70, w = W - 140, bw = w / bins.length, base = 1240;
    bins.forEach((v, i) => { const m = i + lo, hgt = v / mx * 760; X.fillStyle = m > 0 ? cH : m < 0 ? cA : '#64748b'; X.fillRect(x0 + i * bw + 1, base - hgt, bw - 2, hgt); });
    X.fillStyle = '#334155'; X.fillRect(x0, base, w, 3); X.fillStyle = '#e2e8f0'; X.fillRect(x0 + (0 - lo) * bw + bw / 2 - 1, base - 800, 2, 820);
    txt(`← ${A} wins`, x0, base + 60, 32, 800, cA); txt(`${Hm} wins →`, x0 + w, base + 60, 32, 800, cH, 'right');
    txt(`${shown.toLocaleString()} sims`, W / 2, base + 130, 40, 900, '#f8fafc', 'center');
    if (u > 2.6) { const kk = eo((u - 2.6) / 0.5); X.globalAlpha = k * kk; card(120, 1440, W - 240, 170); txt(`${fav.ab} WIN ${pct(fav.p, 1)}`, W / 2, 1520, 56, 900, fav.c, 'center'); txt('Not a lock: the other side wins plenty of these', W / 2, 1575, 28, 700, '#94a3b8', 'center'); }
    X.globalAlpha = 1; return;
  }
  // ---- the most typical sim, played out
  const per = sc.per, items = sc.items, gu = clamp01((t - T2) / TT.game), tg = Math.min(1, gu * 1.03);
  let a = 0, h = 0, last = [], bannerIt = null; const worm = [[0, 0]];
  for (const it of items) { if (it.t > tg) break; if (it.side === 'a') a += it.pts; else h += it.pts; worm.push([it.t, h - a]); last.push(it); if (it.banner && (tg - it.t) * TT.game < 1.4) bannerIt = it; }
  if (t >= T3) { a = sc.A; h = sc.H; }
  const q = Math.min(per.n, Math.floor(tg * per.n) + 1), done = t >= T3, NB = sc.nba;
  // NBA box-score table: the 5 on the floor during the game, everyone who played on the box-score page
  const COLS = full => full ? [['MIN', 382], ['PTS', 446], ['REB', 506], ['AST', 563], ['STL', 617], ['BLK', 670], ['FG', 752], ['3PT', 862], ['FT', 966]]
    : [['PTS', 520], ['REB', 610], ['AST', 695], ['3PM', 778], ['STL', 855], ['BLK', 925], ['FG', 990]];
  const stat = (b, k, id) => { b = b || {}; if (k === 'MIN') return String(Math.round(NB.min[id] || 0)); if (k === 'FG') return `${b.fgm || 0}-${b.fga || 0}`; if (k === '3PT') return `${b.tpm || 0}-${b.tpa || 0}`; if (k === 'FT') return `${b.ftm || 0}-${b.fta || 0}`;
    return String(b[{ PTS: 'pts', REB: 'reb', AST: 'ast', '3PM': 'tpm', STL: 'stl', BLK: 'blk' }[k]] || 0); };
  const boxTable = (sd, y, ppl, box, full, hot, k0) => {
    const c = sd === 'a' ? cA : cH, ab2 = sd === 'a' ? A : Hm, nm = sd === 'a' ? (ev.awayName || A) : (ev.homeName || Hm), rh = full ? 44 : 52, cols = COLS(full), hdr = full ? 58 : 62;
    const h2 = hdr + ppl.length * rh + (full ? 52 : 14); card(60, y, W - 120, h2); rr(60, y, 12, h2, 6); X.fillStyle = c; X.fill();
    txt(full ? nm.toUpperCase() : `${ab2} · ON THE FLOOR`, 96, y + 42, full ? 26 : 26, 900, c, 'left', full ? 248 : 360);
    cols.forEach(([k2, x]) => txt(k2, x, y + 42, 22, 800, '#94a3b8', 'center'));
    ppl.forEach((p, i) => { const yy = y + hdr + i * rh, b = box[p.id], isHot = hot?.has(p.id);
      X.globalAlpha = k0 == null ? 1 : k0(i);
      if (isHot) { rr(72, yy + 4, W - 144, rh - 6, 10); X.fillStyle = c + '38'; X.fill(); }
      if (full && i === 5) { X.fillStyle = 'rgba(148,163,184,.25)'; X.fillRect(96, yy + 1, W - 192, 2); }
      { const wt = i < 5 || !full ? 800 : 600, sz = full ? 27 : 31, mw = full ? 246 : 340, pre = full ? '' : (p.jersey ? '#' + p.jersey + ' ' : '');
        X.font = `${wt} ${sz}px ${F}`; let nm2 = pre + p.name;   // a long name becomes "G. Antetokounmpo" rather than shrinking to an unreadable size
        if (X.measureText(nm2).width > mw * 1.12) { const parts = p.name.split(' '); if (parts.length > 1) nm2 = pre + parts[0][0] + '. ' + parts.slice(1).join(' '); }
        txt(nm2, 96, yy + rh - 14, sz, wt, '#f1f5f9', 'left', mw); }
      cols.forEach(([k2, x]) => { const v = stat(b, k2, p.id); txt(v, x, yy + rh - 14, full ? 27 : 32, k2 === 'PTS' ? 900 : 700, k2 === 'PTS' ? '#fff' : v === '0' || v === '0-0' ? '#64748b' : '#e2e8f0', 'center'); }); });
    X.globalAlpha = 1;
    if (full) { const yy = y + hdr + ppl.length * rh, tot = {}; for (const p of ppl) { const b = box[p.id] || {}; for (const kk of Object.keys(b)) tot[kk] = (tot[kk] || 0) + b[kk]; }
      X.fillStyle = 'rgba(148,163,184,.25)'; X.fillRect(96, yy + 2, W - 192, 2); txt('TEAM', 96, yy + 38, 26, 900, '#cbd5e1');
      cols.forEach(([k2, x]) => { if (k2 !== 'MIN') txt(stat(tot, k2), x, yy + 38, 25, 900, '#fff', 'center'); }); }
    return y + h2;
  };
  if (NB && t >= T4) {   // ---- full box scores, both teams
    const u = t - T4, k = eo(u / 0.5); X.globalAlpha = k;
    txt('FINAL BOX SCORE', W / 2, 205, 32, 900, '#facc15', 'center');
    card(60, 230, W - 120, 110); txt(`${A}  ${sc.A}`, W / 2 - 60, 305, 58, 900, cA, 'right'); txt('–', W / 2, 303, 44, 700, '#64748b', 'center'); txt(`${sc.H}  ${Hm}`, W / 2 + 60, 305, 58, 900, cH);
    X.globalAlpha = 1;
    const who = sd => [...NB.T[sd].starters, ...NB.T[sd].bench].filter(p => (NB.min[p.id] || 0) >= 0.5 || NB.final[p.id]);
    const yA = boxTable('a', 370, who('a'), NB.final, true, null, i => eo((u - 0.15 - i * 0.05) / 0.4));
    const yB = boxTable('h', yA + 26, who('h'), NB.final, true, null, i => eo((u - 0.6 - i * 0.05) / 0.4));
    if (u > 2 && yB < H - 200) { X.globalAlpha = eo((u - 2) / 0.5); rr(140, Math.min(H - 200, yB + 40), W - 280, 110, 55); const gg = X.createLinearGradient(140, 0, W - 140, 0); gg.addColorStop(0, '#10b981'); gg.addColorStop(1, '#0ea5e9'); X.fillStyle = gg; X.fill(); txt('Who you got?', W / 2, Math.min(H - 200, yB + 40) + 74, 46, 900, '#04120c', 'center'); X.globalAlpha = 1; }
    return;
  }
  if (NB && !done) {   // ---- NBA live: scoreboard with clock, last plays, the 10 players on the floor, line score
    const tq = Math.min(per.n - 1e-6, tg * per.n), box = {}, lastAt = {}; let last2 = [];
    NB.plays.forEach((x, i) => { if (x.t > tq) return; for (const p of clipCredit(box, x)) if (p) lastAt[p.id] = x.t; last2.push(i); });
    last2 = last2.slice(-3);
    const hot = new Set(Object.keys(lastAt).filter(id => (tq - lastAt[id]) / per.n * TT.game < 0.7));
    txt('THE MOST TYPICAL GAME', W / 2, 205, 30, 900, '#facc15', 'center');
    const sy = 230; card(60, sy, W - 120, 170);
    rr(60, sy, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cA + '40'; X.fill(); rr(W / 2 + 80, sy, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cH + '40'; X.fill();
    txt(A, 100, sy + 70, 46, 900, '#fff'); txt(String(a), W / 2 - 110, sy + 135, 100, 900, '#fff', 'right');
    txt(Hm, W - 100, sy + 70, 46, 900, '#fff', 'right'); txt(String(h), W / 2 + 110, sy + 135, 100, 900, '#fff');
    const clk = sbClock(tq, per).split(' '); txt(clk[0], W / 2, sy + 72, 34, 900, '#e2e8f0', 'center'); txt(clk[1] || '', W / 2, sy + 118, 30, 700, '#94a3b8', 'center');
    const fy2 = sy + 195; card(60, fy2, W - 120, 175);
    last2.slice().reverse().forEach((i, j) => { const x = NB.plays[i]; X.globalAlpha = j ? 0.72 - j * 0.15 : 1; X.fillStyle = x.side === 'a' ? cA : cH; X.fillRect(96, fy2 + 22 + j * 50, 8, 36);
      txt(NB.text[i], 122, fy2 + 50 + j * 50, j ? 27 : 31, j ? 600 : 800, '#f1f5f9', 'left', W - 240); }); X.globalAlpha = 1;
    const sortF = sd => { const f = sbNbaFive(NB.T[sd], tq), order = [...NB.T[sd].starters, ...NB.T[sd].bench]; return f.slice().sort((x, y) => order.indexOf(x) - order.indexOf(y)); };
    const yA = boxTable('a', fy2 + 200, sortF('a'), box, false, hot);
    const yB = boxTable('h', yA + 22, sortF('h'), box, false, hot);
    const ly = yB + 24, cols = per.n + 1, cw = (W - 300) / cols, ls = { a: new Array(per.n).fill(0), h: new Array(per.n).fill(0) };
    for (const it of last) ls[it.side][Math.min(per.n - 1, Math.floor(it.t * per.n))] += it.pts;
    card(60, ly, W - 120, 200);
    for (let k2 = 0; k2 < cols; k2++) txt(k2 < per.n ? `${per.lab}${k2 + 1}` : 'T', 240 + cw * (k2 + 0.5), ly + 48, 24, 800, '#94a3b8', 'center');
    [['a', A, cA, a], ['h', Hm, cH, h]].forEach(([sd, ab2, c, tot], r2) => { const yy = ly + 110 + r2 * 62; txt(ab2, 100, yy, 36, 900, c);
      for (let k2 = 0; k2 < per.n; k2++) txt(k2 < q ? String(ls[sd][k2]) : '·', 240 + cw * (k2 + 0.5), yy, 36, 800, k2 < q ? '#f1f5f9' : '#475569', 'center');
      txt(String(tot), 240 + cw * (per.n + 0.5), yy, 40, 900, '#fff', 'center'); });
    return;
  }
  if (!done) txt('THE MOST TYPICAL GAME', W / 2, 230, 32, 900, '#facc15', 'center');
  // scoreboard
  const sbY = done ? 300 : 270; card(60, sbY, W - 120, 220);
  rr(60, sbY, (W - 120) / 2 - 70, 220, 26); X.fillStyle = cA + '40'; X.fill(); rr(W / 2 + 70, sbY, (W - 120) / 2 - 70, 220, 26); X.fillStyle = cH + '40'; X.fill();
  txt(A, 110, sbY + 90, 54, 900, '#fff'); txt(String(a), W / 2 - 110, sbY + 160, 120, 900, '#fff', 'right');
  txt(Hm, W - 110, sbY + 90, 54, 900, '#fff', 'right'); txt(String(h), W / 2 + 110, sbY + 160, 120, 900, '#fff');
  txt(done ? 'FINAL' : `${per.lab}${q}`, W / 2, sbY + 105, 36, 900, done ? '#facc15' : '#e2e8f0', 'center');
  // worm: home margin through the game
  const wy = sbY + 280, wh = 300, wx = 80, ww = W - 160, mm = Math.max(8, ...worm.map(p => Math.abs(p[1])), Math.abs(sc.H - sc.A));
  card(60, wy - 30, W - 120, wh + 60); X.fillStyle = 'rgba(148,163,184,.25)'; X.fillRect(wx, wy + wh / 2, ww, 2);
  for (let k2 = 1; k2 < per.n; k2++) { X.fillStyle = 'rgba(148,163,184,.12)'; X.fillRect(wx + ww * k2 / per.n, wy, 2, wh); }
  txt(`${Hm} ↑`, wx + 6, wy + 28, 24, 800, cH); txt(`${A} ↓`, wx + 6, wy + wh - 10, 24, 800, cA);
  X.beginPath(); let px = wx, py = wy + wh / 2; X.moveTo(px, py);
  for (const [tt, m] of worm) { const nx = wx + ww * tt, ny = wy + wh / 2 - m / mm * (wh / 2 - 10); X.lineTo(nx, py); X.lineTo(nx, ny); px = nx; py = ny; }
  X.lineTo(wx + ww * tg, py); X.strokeStyle = '#f8fafc'; X.lineWidth = 5; X.stroke();
  X.beginPath(); X.arc(wx + ww * tg, py, 10, 0, Math.PI * 2); X.fillStyle = (h - a) > 0 ? cH : (h - a) < 0 ? cA : '#e2e8f0'; X.fill();
  // feed
  const fy = wy + wh + 70; card(60, fy, W - 120, 330); txt(done ? 'HOW IT ENDED' : 'PLAY-BY-PLAY', 100, fy + 52, 24, 800, '#94a3b8');
  last.slice(-4).reverse().forEach((it, i) => { X.globalAlpha = i ? 0.75 - i * 0.12 : 1; X.fillStyle = it.side === 'a' ? cA : cH; X.fillRect(100, fy + 84 + i * 62, 8, 42);
    txt(it.text || `${it.side === 'a' ? A : Hm} +${it.pts}`, 128, fy + 116 + i * 62, i ? 30 : 34, i ? 600 : 800, '#f1f5f9', 'left', W - 260); }); X.globalAlpha = 1;
  if (bannerIt && !done) { const age = (tg - bannerIt.t) * TT.game, k = eo(age / 0.25) * (age > 1.1 ? clamp01((1.4 - age) / 0.3) : 1), c = bannerIt.side === 'a' ? cA : cH, bc = bannerIt.turn ? (bannerIt.side === 'a' ? cH : cA) : c;
    X.globalAlpha = k; rr(90, fy - 190, W - 180, 150, 30); X.fillStyle = bc; X.fill(); txt(bannerIt.banner, W / 2, fy - 95, 84, 900, '#fff', 'center'); X.globalAlpha = 1; }
  if (!done) {   // line score so far
    const ly = fy + 380, cols = per.n + 1, cw = (W - 300) / cols, ls = { a: new Array(per.n).fill(0), h: new Array(per.n).fill(0) };
    for (const it of last) ls[it.side][Math.min(per.n - 1, Math.floor(it.t * per.n))] += it.pts;
    card(60, ly, W - 120, 250);
    for (let k2 = 0; k2 < cols; k2++) txt(k2 < per.n ? `${per.lab}${k2 + 1}` : 'T', 240 + cw * (k2 + 0.5), ly + 60, 26, 800, '#94a3b8', 'center');
    [['a', A, cA, a], ['h', Hm, cH, h]].forEach(([sd, ab2, c, tot], r2) => { const yy = ly + 135 + r2 * 75; txt(ab2, 100, yy, 40, 900, c);
      for (let k2 = 0; k2 < per.n; k2++) txt(k2 < q ? String(ls[sd][k2]) : '·', 240 + cw * (k2 + 0.5), yy, 40, 800, k2 < q ? '#f1f5f9' : '#475569', 'center');
      txt(String(tot), 240 + cw * (per.n + 0.5), yy, 44, 900, '#fff', 'center'); });
    return;
  }
  // ---- final card (on top of the finished game)
  const u = t - T3, k = eo(u / 0.6); X.globalAlpha = k;
  const y0 = fy + 380; card(60, y0, W - 120, 300);
  txt(`Model average: ${A} ${s.avgAway.toFixed(1)} – ${s.avgHome.toFixed(1)} ${Hm}`, W / 2, y0 + 70, 34, 800, '#cbd5e1', 'center', W - 180);
  txt(`${Hm} win ${pct(s.pHome, 1)}`, W / 2 - 200, y0 + 160, 50, 900, cH, 'center'); txt(`${A} win ${pct(s.pAway, 1)}`, W / 2 + 200, y0 + 160, 50, 900, cA, 'center');
  txt(`This was sim #${(D.idx + 1).toLocaleString()} of ${s.n.toLocaleString()} · the result closest to the typical score`, W / 2, y0 + 240, 24, 600, '#94a3b8', 'center', W - 180);
  if (u > 1) { const kk = eo((u - 1) / 0.5); X.globalAlpha = kk; rr(140, H - 230, W - 280, 120, 60); const gg = X.createLinearGradient(140, 0, W - 140, 0); gg.addColorStop(0, '#10b981'); gg.addColorStop(1, '#0ea5e9'); X.fillStyle = gg; X.fill(); txt('Who you got?', W / 2, H - 152, 48, 900, '#04120c', 'center'); }
  X.globalAlpha = 1;
}
const clipTotal = D => { const T = D?.times || CLIP_T; return T.hook + T.model + T.dist + T.game + T.final + (T.box || 0); };
function clipMime() {
  const c = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return typeof MediaRecorder !== 'undefined' ? c.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || '' : '';
}
function clipOpen() {
  const ev = sbEvent(), s = SB.sim; if (!ev || !s || CLIP.busy) return;
  if (!CLIP.logo) { CLIP.logo = new Image(); CLIP.logo.src = 'img/logo-192.png'; }
  const D = clipData(ev, s), total = clipTotal(D), mime = clipMime();
  const box = document.createElement('div'); box.className = 'clip-modal'; box.id = 'clipModal';
  box.innerHTML = `<div class="clip-in"><div class="clip-hd"><b>🎬 Export clip</b><span class="xs muted">${esc(ev.awayAbbr)} @ ${esc(ev.homeAbbr)} · ${Math.round(total)} s · 1080×1920</span><button type="button" class="sgp-x" id="clipClose" aria-label="Close">✕</button></div>
    <canvas id="clipCv" width="${CLIP_W}" height="${CLIP_H}"></canvas>
    <div class="clip-bar"><i id="clipProg"></i></div>
    <div class="clip-act"><button type="button" class="btn-soft xs" id="clipPlay">▶ Preview</button><button type="button" class="btn-go xs" id="clipRec" ${mime ? '' : 'disabled'}>⏺ Record video</button><span class="xs muted" id="clipMsg">${mime ? `Recording plays the clip once in real time (${Math.round(total)} s). Keep this tab open.` : "This browser can't record video. Try Chrome, Edge or Safari."}</span></div>
    <div class="clip-out" id="clipOut"></div></div>`;
  document.body.appendChild(box);
  const cv = box.querySelector('#clipCv'), X = cv.getContext('2d');
  const paint = t => { clipDraw(X, D, t); const pr = box.querySelector('#clipProg'); if (pr) pr.style.width = `${Math.min(100, t / total * 100).toFixed(1)}%`; };
  const stop = () => { cancelAnimationFrame(CLIP.raf); CLIP.raf = 0; };
  const play = onEnd => { stop(); const t0 = performance.now(); const step = () => { const t = (performance.now() - t0) / 1000; paint(Math.min(t, total)); if (t < total) CLIP.raf = requestAnimationFrame(step); else { CLIP.raf = 0; onEnd?.(); } }; step(); };
  (document.fonts?.ready || Promise.resolve()).then(() => paint(1.8));
  CLIP.logo.onload = () => { if (!CLIP.raf) paint(1.8); };
  const close = () => { stop(); try { CLIP.rec?.state === 'recording' && CLIP.rec.stop(); } catch {} CLIP.busy = false; box.remove(); };
  box.addEventListener('click', e => {
    if (e.target === box || e.target.closest('#clipClose')) { close(); return; }
    if (e.target.closest('#clipPlay')) { if (!CLIP.busy) play(); return; }
    if (e.target.closest('#clipRec')) {
      if (CLIP.busy || !mime) return; CLIP.busy = true;
      const recBtn = box.querySelector('#clipRec'), msg = box.querySelector('#clipMsg'); recBtn.disabled = true; msg.textContent = 'Recording… keep this tab in front until it finishes.';
      let stream; try { stream = cv.captureStream(30); } catch { msg.textContent = "This browser can't record the canvas."; CLIP.busy = false; return; }
      const chunks = [], rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 }); CLIP.rec = rec;
      rec.ondataavailable = e2 => { if (e2.data?.size) chunks.push(e2.data); };
      rec.onstop = () => {
        CLIP.busy = false; recBtn.disabled = false; stream.getTracks().forEach(tr => tr.stop());
        if (!box.isConnected) return;
        const ext = /mp4/.test(mime) ? 'mp4' : 'webm', blob = new Blob(chunks, { type: mime.split(';')[0] }), name = `${ev.sport}_${ev.awayAbbr}_at_${ev.homeAbbr}_sim.${ext}`.replace(/[^\w.@-]/g, '_'), url = URL.createObjectURL(blob);
        const file = typeof File !== 'undefined' ? new File([blob], name, { type: blob.type }) : null, canShare = !!(file && navigator.canShare?.({ files: [file] }));
        box.querySelector('#clipOut').innerHTML = `<a class="btn-go xs" href="${url}" download="${esc(name)}">⬇ Download ${ext.toUpperCase()} (${(blob.size / 1048576).toFixed(1)} MB)</a>${canShare ? '<button type="button" class="btn-soft xs" id="clipShare">📤 Share</button>' : ''}`;
        msg.textContent = ext === 'webm' ? 'Done. TikTok accepts WebM uploads; if your app wants MP4, Safari and newer Chrome record MP4 directly.' : 'Done.';
        box.querySelector('#clipShare')?.addEventListener('click', () => navigator.share({ files: [file], title: `${ev.awayAbbr} @ ${ev.homeAbbr}: ${s.n.toLocaleString()} sims` }).catch(() => {}));
      };
      paint(0); rec.start(500); play(() => setTimeout(() => { try { rec.stop(); } catch {} }, 300));
    }
  });
}

function sbInit() {
  $('sbSearch').addEventListener('input', e => { SB.q = e.target.value; renderBreakdown(); });
  $('view-breakdown').addEventListener('click', e => {
    const g = e.target.closest('[data-sbev]');
    if (g) { SB.eid = g.dataset.sbev; APP.eventId = SB.eid; renderBreakdown(); return; }
    if (e.target.closest('#sbClip')) { clipOpen(); return; }
    if (e.target.closest('#sbAgain')) { SB.pick++; const ev = sbEvent(); if (ev && SB.sim) sbBroadcast(ev, SB.sim); return; }
    const c = e.target.closest('[data-sbc]');
    if (c) { const v = c.dataset.sbc;
      if (v === 'pause') { if (!SBN.done) { SBN.paused = true; $('sbPause')?.classList.add('on'); $('sbPlay')?.classList.remove('on'); } }
      else if (v === 'play') {
        if (SBN.done) { const ev = sbEvent(); if (ev && SB.sim) sbBroadcast(ev, SB.sim); }   // replay the same game from the tip
        else { SBN.paused = false; $('sbPlay')?.classList.add('on'); $('sbPause')?.classList.remove('on'); } }
      else if (v === 'end') { SBN.tok++; SBN.finish?.(); }
      else { SBN.speed = +v; document.querySelectorAll('[data-sbc]').forEach(b => { if (/^\d+$/.test(b.dataset.sbc)) b.classList.toggle('on', b.dataset.sbc === v); }); }
      return; }
    if (e.target.closest('#sbReplay')) { const ev = sbEvent(); if (ev && SB.sim) sbHist(ev, SB.sim); return; }
    if (e.target.closest('#sbFtdMore')) { SB.ftdAllN = 99; const ev = sbEvent(); if (ev && SB.sim) $('sbFtdAll').innerHTML = sbFtdAllHtml(ev, SB.sim); return; }
    if (e.target.closest('#sbTipsBtn')) { sbToggleTips(); return; }
    if (e.target.closest('#sbLoadProps') || e.target.closest('[data-sbload]')) { const ev = sbEvent(); if (ev && SB.sim) sbLoadProps(ev, SB.sim); return; }
    const om = e.target.closest('[data-oumk],[data-outm]');
    if (om) { if (om.dataset.oumk) SB.ouMk = om.dataset.oumk; else SB.ouTeam = om.dataset.outm; const ev = sbEvent(); if (ev && SB.sim) $('sbOU').innerHTML = sbOUHtml(ev, SB.sim); return; }
    if (e.target.closest('#sbMore')) { SB.logN += 25; sbPaintLog(); return; }
    const ga = e.target.closest('[data-sgpadd]'); if (ga) { try { sgpAddLeg(JSON.parse(ga.dataset.sgpadd)); } catch {} sgpPaint(); return; }
    const gd = e.target.closest('[data-sgpdel]'); if (gd) { SGP.legs.splice(+gd.dataset.sgpdel, 1); sgpPaint(); return; }
    const gs = e.target.closest('[data-sgpset]'); if (gs) { try { SGP.legs = JSON.parse(gs.dataset.sgpset); } catch {} sgpPaint(); $('sgpBox')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    if (e.target.closest('#sgpClear')) { SGP.legs = []; SGP.price = ''; sgpPaint(); return; }
    if (e.target.closest('#sgpSug')) { SGP.sugOpen = !SGP.sugOpen; sgpPaint(); return; }
  });
  $('view-breakdown').addEventListener('change', e => {
    if (e.target.id === 'sbLogAll') { SB.logAll = e.target.checked; sbPaintLog(); return; }
    if (e.target.id === 'sgpPick') { SGP.pick = e.target.value; sgpPaint(); return; }
    if (e.target.dataset.sgpline != null) { const l = SGP.legs[+e.target.dataset.sgpline], v = +e.target.value; if (l && Number.isFinite(v)) { l.line = l.k === 'pl' || l.k === 'tot' || l.k === 'tt' ? Math.max(0, v) : v; } sgpPaint(); return; }
    if (e.target.id === 'sgpPrice') { const v = String(e.target.value).trim().replace(/^\+/, ''); SGP.price = /^-?\d{3,5}$/.test(v) && Math.abs(+v) >= 100 ? (+v > 0 ? '+' + v : v) : ''; sgpPaint(); }
  });
}
/* =====================================================================
   📋 MATCHUP SHEET (Simulator, NBA) — per game: each team's starters + top bench with season averages
   (MIN/PTS/REB/AST/3PM/USG%), tonight's opponent's last-14-day rank vs his position for each stat,
   the opponent defense's field-goal attempts allowed by zone (last 30 days), pace, lines.
   Slate view: projection tables (model projection vs the books' line, diff, diff %, matchup rank).
   All from this season's ESPN box scores + the model. Rank 1 = allows the least (tough), 30 = allows the most.
   ===================================================================== */
const MS = { view: 'game', mk: 'pts', sort: 'dp', dir: -1, loading: false, key: null, d: null };
const MS_ST = [['pts', 'PTS', l => l.pts], ['reb', 'REB', l => l.reb], ['ast', 'AST', l => l.ast], ['tpm', '3PM', l => l.tpm]];
const MS_ZONES = ['Restricted', 'Paint', 'Midrange', 'Corner 3', 'Wing/Top 3'];
function msData() {
  const key = `${BOX.ver}|${Object.keys(boxCache()).length}`; if (MS.key === key && MS.d) return MS.d;
  const t0 = AN_SP.NBA.start().getTime(), P = {}, T = {};
  for (const [k, b] of Object.entries(boxCache())) {
    if (!k.startsWith('NBA:') || !b.pl?.length || !b.date) continue;
    const dt = new Date(b.date).getTime(); if (dt < t0) continue;
    const L = b.pl.map(a => AN_SP.NBA.line(a)), tids = [...new Set(L.map(l => l.team))]; if (tids.length !== 2) continue;
    const tot = {};
    for (const tid of tids) { const ls = L.filter(l => l.team === tid); tot[tid] = { poss: ls.reduce((x, l) => x + (l.fga || 0) + 0.44 * (l.fta || 0) + (l.to || 0), 0), min: ls.reduce((x, l) => x + l.min, 0), hasU: ls.some(l => l.fga !== undefined) }; }
    for (const l of L) {
      const o = (P[l.id] ||= { id: l.id, name: l.name, team: l.team, pos: l.pos, g: 0, min: 0, pts: 0, reb: 0, ast: 0, tpm: 0, up: 0, ud: 0, last: 0 });
      o.g++; o.min += l.min; o.pts += l.pts; o.reb += l.reb; o.ast += l.ast; o.tpm += l.tpm;
      if (dt >= o.last) { o.last = dt; o.team = l.team; }
      const tm = tot[l.team];   // usage % = his plays used (FGA + 0.44·FTA + TO) / the team's while he was on the floor
      if (tm.hasU && tm.poss > 0 && tm.min > 0) { o.up += (l.fga || 0) + 0.44 * (l.fta || 0) + (l.to || 0); o.ud += l.min * tm.poss * 5 / tm.min; }
    }
    for (const tid of tids) { const opp = tids.find(x => x !== tid);
      (T[tid] ||= []).push({ dt, against: L.filter(l => l.team === opp), zn: b.zn?.[opp] || null, poss: (tot[tid].poss + tot[opp].poss) / 2 }); }
  }
  MS.key = key; MS.d = { P, T }; return MS.d;
}
// rank every team (1 = allows the least) on a per-game average over the last `days` (falls back to the season when < 3 games)
function msRank(days, f) {
  const { T } = msData(), cut = Date.now() - days * 864e5, vals = {};
  for (const [tid, gs] of Object.entries(T)) { let w = gs.filter(g => g.dt >= cut); if (w.length < 3) w = gs; if (w.length < 2) continue; const xs = w.map(f).filter(v => v !== null); if (xs.length) vals[tid] = anAvg(xs); }
  const sorted = Object.values(vals).sort((a, b) => a - b), out = {};
  for (const [tid, v] of Object.entries(vals)) out[tid] = { r: sorted.filter(x => x < v - 1e-9).length + 1, of: sorted.length, v };
  return out;
}
const msPosRanks = {};
function msPosRank(stat, pos) {
  const k = `${stat}|${pos}|${MS.key}`; if (msPosRanks[k]) return msPosRanks[k];
  const f = MS_ST.find(x => x[0] === stat)[2];
  return (msPosRanks[k] = msRank(14, g => g.against.filter(l => !pos || l.pos === pos).reduce((a, l) => a + f(l), 0)));
}
const msHeat = (r, of) => { if (!r) return ''; const t = (r - 1) / Math.max(1, of - 1); return t >= 0.8 ? 'h5' : t >= 0.6 ? 'h4' : t >= 0.4 ? 'h3' : t >= 0.2 ? 'h2' : 'h1'; };   // h5 = allows the most (good for the player)
function msPlayer(rec, oppId) {
  const { P } = msData(), o = P[rec.playerId], pos = ['G', 'F', 'C'].includes(rec.group) ? rec.group : o?.pos || null;
  const avg = k => o && o.g ? o[k] / o.g : null;
  return { name: rec.playerName, pa: rec.posAbbr || rec.group || '', pos, g: o?.g || 0, min: avg('min'), st: MS_ST.map(([k]) => ({ k, v: avg(k), rk: pos ? msPosRank(k, pos)[oppId] : null })), usg: o && o.ud > 0 ? o.up / o.ud : null, status: rec.status };
}
function msTeamBlock(ev, side) {
  const tid = String(side === 'home' ? ev.homeTeamId : ev.awayTeamId), oppId = String(side === 'home' ? ev.awayTeamId : ev.homeTeamId);
  const abbr = side === 'home' ? ev.homeAbbr : ev.awayAbbr, name = side === 'home' ? ev.homeName : ev.awayName, oppAbbr = side === 'home' ? ev.awayAbbr : ev.homeAbbr;
  const slots = buildSlots('NBA', tid, ev), starters = slots.filter(s => /^S/.test(s.slot) && s.player), bench = slots.filter(s => /^B/.test(s.slot) && s.player).slice(0, 2);
  const L = linesFor(ev), ml = side === 'home' ? L.homeMl : L.awayMl, spread = L.spread === null ? null : side === 'home' ? L.spread : -L.spread;
  const pace = msRank(3650, g => g.poss)[tid], paceR = pace ? pace.of + 1 - pace.r : null;   // pace: 1 = fastest
  const zoneR = MS_ZONES.map((_, z) => msRank(30, g => g.zn ? g.zn[z] : null)[oppId]);   // tonight's opponent defense: FGA allowed by zone
  const row = s => { const x = msPlayer(s.player, oppId), out = /out|doubt/i.test(x.status || '');
    return `<tr class="${out ? 'ms-out' : ''}"><td class="ms-name"><b>${esc(x.name)}</b> <span class="muted">${esc(x.pa)}</span>${out ? ' <span class="rose">OUT</span>' : ''}</td><td class="mono">${x.min === null ? '—' : x.min.toFixed(1)}</td>
      ${x.st.map(c => `<td><div class="ms-cell"><span class="mono">${c.v === null ? '—' : c.v.toFixed(1)}</span>${c.rk ? `<i class="ms-rk ${msHeat(c.rk.r, c.rk.of)}" title="${esc(oppAbbr)} is #${c.rk.r} of ${c.rk.of} in ${c.k.toUpperCase()} allowed to ${x.pos === 'G' ? 'guards' : x.pos === 'F' ? 'forwards' : 'centers'}, last 14 days (30 = allows the most)">${c.rk.r}</i>` : ''}</div></td>`).join('')}
      <td class="mono">${x.usg === null ? '—' : (x.usg * 100).toFixed(1) + '%'}</td></tr>`; };
  return `<div class="ms-team">
    <div class="ms-head"><div><b class="ms-abbr">${esc(abbr)}</b> <span class="xs muted">${esc(name || '')} · ${side === 'home' ? 'home' : 'away'}</span></div>
      <div class="ms-chips"><span><i>ML</i>${ml ? fmtOdds(ml) : '—'}</span><span><i>Spread</i>${spread === null ? '—' : signed(spread)}</span><span><i>Total</i>${L.total ?? '—'}</span><span class="${paceR ? msHeat(pace.r, pace.of) : ''}"><i>Pace</i>${paceR ? '#' + paceR : '—'}</span></div></div>
    <div class="table-wrap"><table class="ms-tbl"><thead><tr><th>Player</th><th>MIN</th>${MS_ST.map(x => `<th>${x[1]}</th>`).join('')}<th>USG%</th></tr></thead>
      <tbody>${starters.map(row).join('') || `<tr><td colspan="7" class="muted">Lineup not loaded yet.</td></tr>`}${bench.length ? `<tr class="ms-div"><td colspan="7">Bench</td></tr>${bench.map(row).join('')}` : ''}</tbody></table></div>
    <div class="ms-zones"><div class="xs muted">${esc(oppAbbr)} defense · FGA allowed by zone, last 30 days (#1 = fewest)</div>
      <div class="ms-zrow">${MS_ZONES.map((z, i) => `<div class="${zoneR[i] ? msHeat(zoneR[i].r, zoneR[i].of) : ''}"><i>${z}</i><b>${zoneR[i] ? zoneR[i].r : '—'}</b></div>`).join('')}</div></div>
  </div>`;
}
function msSlate() {
  const mk = MS.mk, mm = { pts: 'nba_pts', reb: 'nba_reb', ast: 'nba_ast', tpm: 'nba_3pm' }[mk], rows = [];
  for (const sim of APP.simCache.values()) {
    if (sim.ev?.sport !== 'NBA' || sim.ev.state !== 'pre' || !sim.players || !gameMatches(sim.ev)) continue;
    for (const r of sim.players) {
      if (r.market !== mm || !(r.mean > 0)) continue;
      const rec = [...REG.players.values()].find(p => p.sport === 'NBA' && p.playerId === String(r.playerId));
      const home = rec ? String(rec.teamId) === String(sim.ev.homeTeamId) : null, oppId = home === null ? null : String(home ? sim.ev.awayTeamId : sim.ev.homeTeamId);
      const pos = rec && ['G', 'F', 'C'].includes(rec.group) ? rec.group : null, rk = pos && oppId ? msPosRank(mk, pos)[oppId] : null;
      const line = STORE.propBook[r.id]?.line ?? null, diff = line === null ? null : r.mean - line;
      rows.push({ name: r.name, team: rec?.teamAbbr || '', game: `${sim.ev.awayAbbr}@${sim.ev.homeAbbr}`, pa: rec?.posAbbr || rec?.group || '', rk, proj: r.mean, line, diff, dp: diff === null || !line ? null : diff / line });
    }
  }
  return msTableHtml(rows, MS_ST.map(x => [x[0], x[1]]), mk, 'data-msmk', MS_ST.find(x => x[0] === mk)[1], 'last 14 days');
}
function msTableHtml(rows, tabs, cur, attr, lab, win) {
  const key = MS.sort, dir = MS.dir, val = r => key === 'rk' ? r.rk?.r ?? null : r[key];
  rows.sort((a, b) => { const x = val(a), y = val(b); if (x === null && y === null) return b.proj - a.proj; if (x === null) return 1; if (y === null) return -1; return typeof x === 'string' ? dir * x.localeCompare(y) : dir * (x - y); });
  const th = (k, l) => `<th><button type="button" class="ms-sort ${MS.sort === k ? 'on' : ''}" data-mssort="${k}">${l}${MS.sort === k ? (MS.dir < 0 ? ' ▾' : ' ▴') : ''}</button></th>`;
  const noLines = !rows.some(r => r.line !== null);
  return `<div class="row between" style="gap:.4rem;flex-wrap:wrap;margin-bottom:.4rem"><div class="ts-scroll">${tabs.map(([k, l]) => `<button type="button" class="ts-chip ${cur === k ? 'on' : ''}" ${attr}="${k}">${l}</button>`).join('')}</div>
      ${noLines ? '<button type="button" class="xs btn-soft" data-mslines>Load lines</button>' : ''}</div>
    ${rows.length ? `<div class="table-wrap ms-scroll"><table class="ms-tbl ms-slate"><thead><tr>${th('name', 'Player')}${th('game', 'Game')}${th('rk', 'Matchup')}${th('proj', lab + ' proj')}${th('line', 'Line')}${th('diff', 'Diff')}${th('dp', 'Diff %')}</tr></thead><tbody>
      ${rows.map(r => `<tr><td class="ms-name"><b>${esc(r.name)}</b> <span class="muted">${esc(r.team)} ${esc(r.pa)}</span></td><td class="mono muted">${esc(r.game)}</td>
        <td>${r.rk ? `<i class="ms-rk ${msHeat(r.rk.r, r.rk.of)}">${r.rk.r}</i>` : '—'}</td><td class="mono b">${r.proj.toFixed(2)}</td><td class="mono">${r.line ?? '—'}</td>
        <td class="mono ${r.diff === null ? 'muted' : r.diff > 0 ? 'green' : 'rose'}">${r.diff === null ? '—' : (r.diff > 0 ? '+' : '') + r.diff.toFixed(2)}</td>
        <td class="mono ${r.dp === null ? 'muted' : Math.abs(r.dp) >= 0.3 ? (r.dp > 0 ? 'ms-big-g' : 'ms-big-r') : r.dp > 0 ? 'green' : 'rose'}">${r.dp === null ? '—' : (r.dp > 0 ? '+' : '') + (r.dp * 100).toFixed(1) + '%'}</td></tr>`).join('')}
    </tbody></table></div>` : '<div class="xs muted">No projections on the slate yet.</div>'}
    <div class="xs muted" style="margin-top:.35rem">Proj = the model's projection (no betting lines inside). Matchup = opponent's rank in this stat allowed to the player's position, ${win} (highest = allows the most). Tap a column to sort.${noLines ? ' Lines appear after Load lines (uses Odds API credits).' : ''}</div>`;
}
/* ---- NFL matchup sheet: QB / RBs / WRs / TE with season per-game stats, each tagged with tonight's opponent's rank
   in that stat allowed to the position over its last 5 games; the opponent defense's yards / points allowed ranks. */
const MSN = { key: null, d: null, rk: {} };
const MSN_ROLE = {
  QB: { n: 1, cols: [['cmp', 'CMP'], ['att', 'ATT'], ['pyd', 'PASS YDS'], ['ptd', 'PASS TD'], ['ryd', 'RUSH YDS']], vol: l => l.att },
  RB: { n: 2, cols: [['car', 'CAR'], ['ryd', 'RUSH YDS'], ['rec', 'REC'], ['cyd', 'REC YDS'], ['td', 'TD']], vol: l => l.car + l.tgt },
  WR: { n: 3, cols: [['tgt', 'TGT'], ['rec', 'REC'], ['cyd', 'REC YDS'], ['td', 'TD'], ['ts', 'TGT %']], vol: l => l.tgt },
  TE: { n: 1, cols: [['tgt', 'TGT'], ['rec', 'REC'], ['cyd', 'REC YDS'], ['td', 'TD'], ['ts', 'TGT %']], vol: l => l.tgt } };
const msnVal = (l, k) => k === 'td' ? (l.rtd || 0) + (l.ctd || 0) : l[k] || 0;
function msnData() {
  const key = `${BOX.ver}|${Object.keys(boxCache()).length}|${Object.keys(AN.nflPos || {}).length}`; if (MSN.key === key && MSN.d) return MSN.d;
  const t0 = AN_SP.NFL.start().getTime(), P = {}, T = {};
  for (const [k, b] of Object.entries(boxCache())) {
    if (!k.startsWith('NFL:') || !b.pl?.length || !b.date) continue;
    const dt = new Date(b.date).getTime(); if (dt < t0) continue;
    const L = b.pl.map(a => { const l = AN_SP.NFL.line(a); l.pos = anPosOf('NFL', l); return l; }), tids = [...new Set(L.map(l => l.team))]; if (tids.length !== 2) continue;
    const pa = {}; for (const tid of tids) pa[tid] = L.filter(l => l.team === tid).reduce((x, l) => x + l.att, 0);
    for (const l of L) {
      const o = (P[l.id] ||= { id: l.id, name: l.name, team: l.team, pos: l.pos, g: 0, att: 0, cmp: 0, pyd: 0, ptd: 0, int: 0, car: 0, ryd: 0, rec: 0, cyd: 0, td: 0, tgt: 0, tpa: 0, last: 0 });
      o.g++; for (const f of ['att', 'cmp', 'pyd', 'ptd', 'int', 'car', 'ryd', 'rec', 'cyd', 'tgt']) o[f] += l[f] || 0; o.td += msnVal(l, 'td'); o.tpa += pa[l.team] || 0;
      if (dt >= o.last) { o.last = dt; o.team = l.team; if (l.pos) o.pos = l.pos; }
    }
    for (const tid of tids) { const opp = tids.find(x => x !== tid), A = L.filter(l => l.team === opp);
      (T[tid] ||= []).push({ dt, against: A, plays: (A.reduce((x, l) => x + l.att + l.car, 0) + L.filter(l => l.team === tid).reduce((x, l) => x + l.att + l.car, 0)) / 2, pa: b.teams?.find(t => t.id === tid) ? (b.teams.find(t => t.id === opp)?.score ?? null) : null }); }
  }
  for (const gs of Object.values(T)) gs.sort((a, b) => b.dt - a.dt);
  MSN.key = key; MSN.d = { P, T }; MSN.rk = {}; return MSN.d;
}
// rank every team (1 = allows the least) on its average over its last `n` games
function msnRank(id, n, f) {
  const k = `${id}|${n}|${MSN.key}`; if (MSN.rk[k]) return MSN.rk[k];
  const vals = {};
  for (const [tid, gs] of Object.entries(msnData().T)) { const w = gs.slice(0, n), xs = w.map(f).filter(v => v !== null && Number.isFinite(v)); if (xs.length >= 2) vals[tid] = anAvg(xs); }
  const sorted = Object.values(vals).sort((a, b) => a - b), out = {};
  for (const [tid, v] of Object.entries(vals)) out[tid] = { r: sorted.filter(x => x < v - 1e-9).length + 1, of: sorted.length, v };
  return (MSN.rk[k] = out);
}
const msnPosRank = (stat, pos) => stat === 'ts' || stat === 'cmp' || stat === 'att' ? null : msnRank(`p|${stat}|${pos}`, 5, g => g.against.filter(l => l.pos === pos).reduce((a, l) => a + msnVal(l, stat), 0));
function msnTeamBlock(ev, side) {
  const tid = String(side === 'home' ? ev.homeTeamId : ev.awayTeamId), oppId = String(side === 'home' ? ev.awayTeamId : ev.homeTeamId);
  const abbr = side === 'home' ? ev.homeAbbr : ev.awayAbbr, name = side === 'home' ? ev.homeName : ev.awayName, oppAbbr = side === 'home' ? ev.awayAbbr : ev.homeAbbr;
  const { P } = msnData(), roster = teamRoster('NFL', tid), out = new Set(roster.filter(r => /out|ir|doubt/i.test(r.status || '')).map(r => r.playerId));
  const mine = Object.values(P).filter(o => o.team === tid);
  const L = linesFor(ev), ml = side === 'home' ? L.homeMl : L.awayMl, spread = L.spread === null ? null : side === 'home' ? L.spread : -L.spread;
  const pace = msnRank('plays', 5, g => g.plays)[tid], paceR = pace ? pace.of + 1 - pace.r : null;   // 1 = most plays
  const groups = Object.entries(MSN_ROLE).map(([pos, R]) => {
    const ps = mine.filter(o => (roster.find(r => r.playerId === o.id)?.group || o.pos) === pos && !out.has(o.id)).sort((a, b) => R.vol(b) / b.g - R.vol(a) / a.g).slice(0, R.n);
    if (!ps.length) return '';
    const rows = ps.map(o => { const rec = roster.find(r => r.playerId === o.id);
      return `<tr><td class="ms-name"><b>${esc(rec?.playerName || o.name)}</b> <span class="muted">${o.g}g</span></td>${R.cols.map(([k]) => {
        const v = k === 'ts' ? (o.tpa ? o.tgt / o.tpa : null) : o[k] / o.g, rk = msnPosRank(k, pos)?.[oppId];
        return `<td><div class="ms-cell"><span class="mono">${v === null ? '—' : k === 'ts' ? (v * 100).toFixed(1) + '%' : v.toFixed(1)}</span>${rk ? `<i class="ms-rk ${msHeat(rk.r, rk.of)}" title="${esc(oppAbbr)} is #${rk.r} of ${rk.of} in ${k.toUpperCase()} allowed to ${pos}s, last 5 games (${rk.of} = allows the most)">${rk.r}</i>` : ''}</div></td>`; }).join('')}</tr>`; }).join('');
    return `<tr class="ms-div"><td>${pos}</td>${R.cols.map(c => `<td>${c[1]}</td>`).join('')}</tr>${rows}`;
  }).join('');
  const def = [['pyd', 'Pass yds'], ['ryd', 'Rush yds'], ['ptd', 'Pass TD'], ['rtd', 'Rush TD'], ['pts', 'Points']].map(([k, lab]) => {
    const rk = k === 'pts' ? msnRank('pts', 5, g => g.pa)[oppId] : msnRank(`d|${k}`, 5, g => g.against.reduce((a, l) => a + (l[k] || 0), 0))[oppId];
    return `<div class="${rk ? msHeat(rk.r, rk.of) : ''}"><i>${lab}</i><b>${rk ? rk.r : '—'}</b></div>`; }).join('');
  return `<div class="ms-team">
    <div class="ms-head"><div><b class="ms-abbr">${esc(abbr)}</b> <span class="xs muted">${esc(name || '')} · ${side}</span></div>
      <div class="ms-chips"><span><i>ML</i>${ml ? fmtOdds(ml) : '—'}</span><span><i>Spread</i>${spread === null ? '—' : signed(spread)}</span><span><i>Total</i>${L.total ?? '—'}</span><span class="${paceR ? msHeat(pace.r, pace.of) : ''}"><i>Plays</i>${paceR ? '#' + paceR : '—'}</span></div></div>
    <div class="table-wrap"><table class="ms-tbl ms-nfl"><tbody>${groups || '<tr><td class="muted">No box scores for this team yet.</td></tr>'}</tbody></table></div>
    <div class="ms-zones"><div class="xs muted">${esc(oppAbbr)} defense · allowed per game, last 5 games (#1 = fewest)</div><div class="ms-zrow">${def}</div></div>
  </div>`;
}
function msnSlate() {
  const MK = [['pyd', 'Pass Yds', 'pass_yds', 'QB'], ['ryd', 'Rush Yds', 'rush_yds', null], ['cyd', 'Rec Yds', 'rec_yds', null], ['rec', 'Receptions', 'rec', null]];
  if (!MK.some(m => m[0] === MS.nmk)) MS.nmk = 'cyd';
  const m = MK.find(x => x[0] === MS.nmk), rows = [];
  for (const sim of APP.simCache.values()) {
    if (sim.ev?.sport !== 'NFL' || sim.ev.state !== 'pre' || !sim.players || !gameMatches(sim.ev)) continue;
    for (const r of sim.players) {
      if (r.market !== m[2] || !(r.mean > 0)) continue;
      const rec = [...REG.players.values()].find(p => p.sport === 'NFL' && p.playerId === String(r.playerId));
      const home = rec ? String(rec.teamId) === String(sim.ev.homeTeamId) : null, oppId = home === null ? null : String(home ? sim.ev.awayTeamId : sim.ev.homeTeamId);
      const pos = rec?.group || null, rk = pos && oppId ? msnPosRank(m[0], pos)?.[oppId] : null;
      const line = STORE.propBook[r.id]?.line ?? null, diff = line === null ? null : r.mean - line;
      rows.push({ name: r.name, team: rec?.teamAbbr || '', game: `${sim.ev.awayAbbr}@${sim.ev.homeAbbr}`, pa: pos || '', rk, proj: r.mean, line, diff, dp: diff === null || !line ? null : diff / line });
    }
  }
  return msTableHtml(rows, MK.map(x => [x[0], x[1]]), MS.nmk, 'data-msnmk', m[1], 'last 5 games');
}
function msRender() {
  const box = $('msBody'); if (!box || !document.querySelector('[data-drop="sheet"]')?.open) return;
  const ev = currentEvent();
  $('msTabs').querySelectorAll('[data-msview]').forEach(b => b.classList.toggle('on', b.dataset.msview === MS.view));
  const SP = APP.sport;
  if (SP !== 'NBA' && SP !== 'NFL') { box.innerHTML = '<div class="xs muted">The matchup sheet covers the NBA and NFL. Pick one of them at the top.</div>'; return; }
  const ready = TS.ready?.[SP], have = Object.keys((SP === 'NFL' ? msnData() : msData()).T).length >= 10;
  const note = ready ? '' : `<div class="xs muted" style="margin-bottom:.4rem">${MS.loading ? `Loading this season's box scores${TS.prog?.[SP] ? ` (${TS.prog[SP].d}/${TS.prog[SP].t})` : ''}… numbers fill in as they arrive.` : ''}</div>`;
  if (!have && !ready) { box.innerHTML = note || '<div class="xs muted">Loading…</div>'; msLoad(); return; }
  if (MS.view === 'slate') { box.innerHTML = note + (SP === 'NFL' ? msnSlate() : msSlate()); if (!ready) msLoad(); return; }
  if (!ev) { box.innerHTML = '<div class="xs muted">Pick a game in the slate above.</div>'; return; }
  box.innerHTML = note + (SP === 'NFL'
    ? `<div class="ms-grid">${msnTeamBlock(ev, 'away')}${msnTeamBlock(ev, 'home')}</div>
    <div class="ms-legend xs muted"><span>Small colored numbers = opponent's rank in that stat allowed to the position, last 5 games:</span><i class="ms-rk h1">1</i> tough <i class="ms-rk h3">16</i> <i class="ms-rk h5">32</i> soft (allows the most) · per-game season averages from ESPN box scores · TGT % = share of his team's pass attempts</div>`
    : `<div class="ms-grid">${msTeamBlock(ev, 'away')}${msTeamBlock(ev, 'home')}</div>
    <div class="ms-legend xs muted"><span>Small colored numbers = opponent's rank vs his position, last 14 days:</span><i class="ms-rk h1">1</i> tough <i class="ms-rk h3">15</i> <i class="ms-rk h5">30</i> soft (allows the most) · USG% from box scores · zones from ESPN play-by-play</div>`);
  if (!ready) msLoad();
}
async function msLoad() {
  const SP = APP.sport; if (MS.loading || TS.ready?.[SP] || !['NBA', 'NFL'].includes(SP)) return; MS.loading = true; TS.ready ||= {}; TS.prog ||= {};
  try { await anEnsureLeague(SP, (d, t) => { TS.prog[SP] = { d, t }; msRender(); }); TS.ready[SP] = true; delete TS.prog[SP]; } catch {}
  MS.loading = false; msRender();
}
function msWire() {
  $('msTabs').addEventListener('click', e => { const b = e.target.closest('[data-msview]'); if (b) { MS.view = b.dataset.msview; msRender(); } });
  $('msBody').addEventListener('click', async e => {
    const m = e.target.closest('[data-msmk]'); if (m) { MS.mk = m.dataset.msmk; msRender(); return; }
    const n = e.target.closest('[data-msnmk]'); if (n) { MS.nmk = n.dataset.msnmk; msRender(); return; }
    const s = e.target.closest('[data-mssort]'); if (s) { const k = s.dataset.mssort; if (MS.sort === k) MS.dir *= -1; else { MS.sort = k; MS.dir = k === 'name' || k === 'game' ? 1 : -1; } msRender(); return; }
    if (e.target.closest('[data-mslines]')) { if (!hasOdds()) { e.target.textContent = 'Add your Odds API key first'; return; } e.target.disabled = true; e.target.textContent = 'Loading lines…'; try { await autoFillLines(APP.sport, false); refreshAllSims(); } catch {} msRender(); }
  });
  document.querySelector('[data-drop="sheet"]').addEventListener('toggle', () => msRender());
}
function paFromOutlier(o) {
  const mm = o.mm; if (!mm) return null;
  const dd = mm === 'nba_dd'; if (o.side === 'Yes' && !dd) return null;
  const pack = (m, sim, pid, team, ev) => {
    const logs = logAll(o.sport, pid, mm) || [];
    const home = ev ? team === ev.homeAbbr : false;
    return { key: `ol|${o.id}`, r: m, sim, line: dd ? 9.5 : o.line, lineLab: dd ? `${o.price > 0 ? '+' : ''}${o.price} yes, ${o.book}` : `${o.side === 'O' ? 'Over' : 'Under'} ${fmtOdds(o.price)} ${o.book}`,
      proj: dd || m.noModel ? null : m.mean, team, opp: ev ? (home ? ev.awayAbbr : ev.homeAbbr) : '', home, logs, win: logs.length >= 10 ? logs.slice(0, 10) : logs, mLabel: o.mLabel, dd };
  };
  // 1) the model projects him
  for (const sim of APP.simCache.values()) {
    if (sim.ev.sport !== o.sport) continue;
    const m = [...(sim.players || []), ...(sim.players?.derived || [])].find(p => (o.pid ? String(p.playerId) === String(o.pid) : normName(p.name) === normName(o.player)) && p.market === mm);
    if (m && (dd || (!m.binary && m.mean > 0))) return pack(m, sim, m.playerId, m.team, sim.ev);
  }
  // 2) no projection (outside the main rotation, or a spelling the model didn't match): ESPN game log only
  const P = fsResolver([...REG.players.values()].filter(p => p.sport === o.sport).map(p => ({ name: p.playerName, value: p })))(o.player);
  if (!P) return { missing: true };
  const k = `${o.sport}:${P.playerId}`;
  if (!REG.logs[k]) {
    if (!PA.fetching?.[k]) { (PA.fetching ||= {})[k] = true; fetchGamelog(o.sport, P.playerId).catch(() => { REG.logs[k] = { t: Date.now(), games: [] }; }).finally(() => { if (APP.view === 'outliers' && OL.chart === o.id) renderOutliers(); }); }
    return { loading: true };
  }
  const ev = [...REG.events.values()].find(e => e.sport === o.sport && e.state === 'pre' && (String(e.awayTeamId) === String(P.teamId) || String(e.homeTeamId) === String(P.teamId)));
  return pack({ id: '', name: P.playerName, team: P.teamAbbr, market: mm, noModel: true }, null, P.playerId, P.teamAbbr, ev);
}
function bindAnalyzer() {
  $('paSport').addEventListener('click', e => { const b = e.target.closest('[data-pasp]'); if (!b || b.dataset.pasp === paSp()) return;
    STORE.pa.sp = b.dataset.pasp; STORE.pa.mkt = paMk()[0][0]; STORE.pa.game = ''; PA.open = null; save(); openAnalyzer(false); });
  $('paMkts').addEventListener('click', e => { const b = e.target.closest('[data-pamkt]'); if (!b) return; STORE.pa.mkt = b.dataset.pamkt; PA.open = null; save(); renderAnalyzer(); });
  $('paGame').addEventListener('change', e => { STORE.pa.game = e.target.value; save(); renderAnalyzer(); });
  $('paSort').addEventListener('change', e => { STORE.pa.sort = e.target.value; save(); renderAnalyzer(); });
  $('paSearch').addEventListener('input', e => { STORE.pa.q = e.target.value; save(); renderAnalyzer(); });
  tsWire(); msWire();
  $('paLoadBtn').addEventListener('click', () => { if (!hasOdds()) { PA.msg = 'Add your Odds API key (Prop outliers) first.'; renderAnalyzer(); return; } openAnalyzer(true); });
  $('paBody').addEventListener('click', e => {
    if (e.target.closest('[data-pareset]')) return;   // (handled at document level)
    if (e.target.closest('[data-paclose]')) { PA.open = null; renderAnalyzer(); return; }
    if (e.target.closest('.pa-detail-box')) return;
    const t = e.target.closest('[data-paopen]'); if (!t) return;
    PA.open = PA.open === t.dataset.paopen ? null : t.dataset.paopen; renderAnalyzer();
    if (PA.open) $('paBody').scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  document.addEventListener('input', e => {
    const s = e.target.closest?.('[data-paslide]'); if (!s) return;
    PA.slide[s.dataset.paslide] = +s.value;
    const x = PA.cur[s.dataset.paslide]; if (!x) return;
    // refresh the chart and numbers only (the slider itself stays, so dragging isn't interrupted)
    const tmp = document.createElement('div'); tmp.innerHTML = paDetail(x);
    const box = s.closest('.pa-detail-box');
    for (const sel of ['.pa-chart', '.pa-stats', '.pa-lval']) { const a = box.querySelector(sel), b = tmp.querySelector(sel); if (a && b) a.innerHTML = b.innerHTML; }
  });
}

// NBA tip-off table: likely jumpers, their records, who wins the tip / gets the ball first, who scores first
function renderTips() {
  const el = $('fsTips'); if (!el) return;
  if (!STORE.fs.sports.includes('NBA')) { el.innerHTML = ''; return; }
  const evs = [...REG.events.values()].filter(e => e.sport === 'NBA' && e.state === 'pre').sort((a, b) => new Date(a.start) - new Date(b.start)).slice(0, 15);
  if (!evs.length) { el.innerHTML = ''; return; }
  const TS = tipStats();
  if (!TS.games) { el.innerHTML = '<div class="inset xs muted">🏀 Tip-off odds appear once recent NBA box scores are loaded: pick NBA at the top and press Scan.</div>'; return; }
  let MI = []; try { MI = [...fsModelIndex().values()].filter(m => m.sim.ev.sport === 'NBA'); } catch {}
  // who takes each team's share of the first basket (starters by projected scoring, bench lumped together)
  const shares = (ev, abbr) => {
    const mine = MI.filter(m => m.sim.ev.eventId === ev.eventId && m.team === abbr); if (!mine.length) return '';
    const T = mine.reduce((a, m) => a + m.p, 0), st = mine.filter(m => m.lineup !== 'bench').sort((a, b) => (a.rank || 9) - (b.rank || 9) || b.p - a.p), bench = mine.filter(m => m.lineup === 'bench').reduce((a, m) => a + m.p, 0);
    const short = n => n.split(' ').filter(w => !/^(jr\.?|sr\.?|ii|iii|iv)$/i.test(w)).slice(-1)[0] || n, g = mine[0]?.games || 0;
    return `<b>${esc(abbr)}</b> scores first ${pct(T, 0)} · first-shot takers${g ? ` (last ${g})` : ''}: ${st.map(m => `<b>${m.rank || ''}.</b> ${esc(short(m.name))} ${g ? `<span class="muted">${m.shots}/${g}</span> ` : ''}<span class="sky" title="model % to score the game's first basket (${pct(m.p / T, 0)} of his team's chance)">${pct(m.p)}</span>`).join(' · ')}${bench > 0 ? ` · bench ${pct(bench)}` : ''}`;
  };
  const rec = j => j ? `${esc(j.name)} <span class="mono muted">${j.w}-${j.n - j.w}</span>${j.usual < j.of ? ` <span class="xs muted">(jumped ${j.usual} of last ${j.of})</span>` : ''}` : '<span class="muted">unknown</span>';
  const cards = evs.map(ev => {
    const t = tipFor(ev, TS), homeFav = t.pHome >= t.pAway, fav = homeFav ? ev.homeAbbr : ev.awayAbbr, pf = Math.max(t.pHome, t.pAway);
    const sf = pf * t.rFirst + (1 - pf) * (1 - t.rFirst);
    const when = new Date(ev.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const posted = Object.keys(REG.pregame[`NBA:${ev.eventId}`]?.starters || {}).length > 0;
    const split = [shares(ev, ev.awayAbbr), shares(ev, ev.homeAbbr)].filter(Boolean);
    return `<div class="ol-card">
      <div class="row between xs"><b>${esc(ev.awayAbbr)} @ ${esc(ev.homeAbbr)}</b><span class="muted">${when}${posted ? ' · ✅ lineups posted' : ''}</span></div>
      <div class="xs" style="margin-top:.4rem">Jump: ${rec(t.away)} <span class="muted">vs</span> ${rec(t.home)}</div>
      <div class="xs" style="margin-top:.3rem">Wins tip / ball first: <b class="mono ${pf >= 0.58 ? 'green' : ''}">${esc(fav)} ${pct(pf, 0)}</b> · Scores first: <b class="mono">${esc(fav)} ${pct(sf, 0)}</b></div>
      ${split.length ? `<div class="xs" style="margin-top:.4rem;line-height:1.5">${split.join('<br>')}</div>` : ''}
    </div>`;
  }).join('');
  el.innerHTML = `<details class="inset" open><summary class="b">🏀 NBA tip-off: who wins the jump, gets the ball first, and scores first</summary>
    <div class="ol-grid" style="margin-top:.5rem">${cards}</div>
    <div class="note">From the opening jump balls in ${TS.games} recent NBA box scores. Each team's jumper is whoever usually jumps for them (limited to tonight's official starters once posted); records (W-L) are shrunk toward 50% because samples are small. The team that wins the tip scores first ${pct(TS.rFirst, 0)} of the time in these games, which feeds the first-basket model. Bottom lines: each team's chance to score the first basket, its starters ranked 1-5 by how often they took the team's first shot in recent games (shots / games), and each one's model % to score the game's first basket (75% that data, 25% scoring projection).</div></details>`;
}
function renderFirst() {
  renderTips();
  const f = STORE.fs;
  $('fsKey').value = STORE.ol.key;
  document.querySelectorAll('#fsSports input').forEach(i => { i.checked = f.sports.includes(i.value); });
  $('fsOnlyPos').checked = f.onlyPos; $('fsMinEV').value = f.minEV; $('fsMinBooks').value = f.minBooks; $('fsSearch').value = f.q;
  $('fsCost').textContent = `1 credit per game (10 books, one market)${FS.events ? ` · ${FS.events} games ≈ ${FS.events} credits` : ''} · games cached under ${STORE.ol.ttl} min are free${OL.credits !== null ? ` · ${OL.credits} credits left` : ''}`;
  const q = normName(f.q);
  const keep = r => f.sports.includes(r.sport) && r.nBooks >= f.minBooks && (!q || normName(r.player).includes(q) || normName(r.team).includes(q) || normName(r.label).includes(q));
  const rows = FS.rows.filter(keep);
  const pass = r => r.ev !== null && r.ev * 100 >= f.minEV && (!f.onlyPos || r.ev > 0);
  const errs = FS.errors.length ? `<div class="banner bad">${FS.errors.map(esc).join('<br>')}</div>` : '';
  const nGames = new Set(rows.map(r => r.eventId)).size;
  $('fsStatus').innerHTML = FS.data.size
    ? `${FS.data.size} games · ${rows.length} players priced · <b class="green">${rows.filter(r => r.ev > 0).length} +EV prices</b>${FS.data.size > nGames ? ` · ${FS.data.size - nGames} game(s) with no first-scorer board posted yet` : ''}`
    : (hasOdds() ? 'Press Scan to load first-scorer boards.' : '<span class="amber">Add your Odds API key to start.</span>');
  const top = rows.filter(r => r.ev > 0 && pass(r)).sort((a, b) => b.ev - a.ev).slice(0, 6);
  const card = r => `<div class="ol-card">
      <div class="row between xs"><span><b>${r.sport === 'NFL' ? '🏈' : '🏀'} ${esc(r.label)}</b> <span class="muted">${esc(r.mLabel)}</span></span>
        <span class="badge ${r.ev > 0.5 ? 's-questionable' : 's-verified'} mono">+${(r.ev * 100).toFixed(1)}%</span></div>
      <div class="row between" style="margin-top:.5rem"><div><div class="b">${esc(r.player)}</div><div class="xs muted">${esc(r.team || '')}${r.lineup ? ` · <span class="${r.lineup === 'bench' ? 'amber' : r.lineup.startsWith('official') ? 'green' : ''}">${r.lineup === 'official starter' ? '✅ starting (official)' : r.lineup === 'projected starter' ? 'projected starter' : 'bench: rarely scores first'}</span>` : ''}${r.rank ? ` · <span title="who takes the team's first shot, among tonight's starters">#${r.rank} first-shot taker${r.fsGames ? ` (${r.shots}/${r.fsGames} games)` : ''}</span>` : ''}</div></div>
        <div class="xl xb mono green">${fmtOdds(r.price)}</div></div>
      <div class="xs" style="margin-top:.4rem">📗 <b>${esc(r.book)}</b> · fair ${fmtOdds(toAmerican(r.pWin))} (${pct(r.pWin)}) · ${r.nBooks} books</div>
      <div class="row between xs" style="margin-top:.4rem"><span>${r.modelP !== null ? `<span class="sky" title="75% data (tip-off + who takes the first shot) · 25% projection (scoring share)">Model ${pct(r.modelP)}</span>${r.pData != null ? ` <span class="muted">(data ${pct(r.pData)} · proj ${pct(r.pProj)})</span>` : ''} · ` : ''}Stake <b class="mono">$${r.stake}</b></span>
</div>
    </div>`;
  $('fsBest').innerHTML = errs + (top.length ? `<div class="xs b" style="margin-bottom:.4rem">Best first-scorer prices on the board</div><div class="ol-grid">${top.map(card).join('')}</div>`
    : FS.data.size ? '<div class="inset xs muted">No +EV first-scorer prices match your filters right now. The full boards are below.</div>' : '');
  const byGame = new Map();
  for (const r of rows) { if (!byGame.has(r.eventId)) byGame.set(r.eventId, []); byGame.get(r.eventId).push(r); }
  $('fsBody').innerHTML = [...byGame.values()].sort((a, b) => new Date(a[0].start) - new Date(b[0].start)).map(list => {
    const r0 = list[0], shown = list.filter(r => !f.onlyPos || pass(r)).sort((a, b) => (b.ev ?? -9) - (a.ev ?? -9));
    const when = new Date(r0.start).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    const holds = Object.values(r0.holds).sort((a, b) => a.hold - b.hold).map(h => `${esc(h.title)} ${h.full ? `${(h.hold * 100).toFixed(0)}%` : 'partial'}`).join(' · ');
    return `<details class="inset" open><summary class="row between"><span><b>${r0.sport === 'NFL' ? '🏈' : '🏀'} ${esc(r0.label)}</b> <span class="xs muted">${when} · ${esc(r0.mLabel)} · ${list.length} players</span></span>
        ${shown[0]?.ev > 0 ? `<span class="xs">Top: <b>${esc(shown[0].player)}</b> <span class="mono green">${fmtOdds(shown[0].price)}</span> ${esc(shown[0].book)}</span>` : ''}</summary>
      <div class="xs muted" style="margin:.35rem 0">Book hold on this board (lower = fairer): ${holds}</div>
      <div class="table-wrap"><table><thead><tr><th>Player</th><th>Team</th><th>Best price</th><th>Book</th><th>Fair</th><th>EV</th><th>Model</th><th>Books</th><th>Stake</th><th></th></tr></thead>
      <tbody>${shown.map(r => `<tr>
        <td><b>${esc(r.player)}</b></td><td class="xs">${esc(r.team || '')}</td>
        <td class="mono b">${fmtOdds(r.price)}</td><td class="xs">${esc(r.book)}</td>
        <td class="mono">${fmtOdds(toAmerican(r.pWin))} <span class="muted">${pct(r.pWin)}</span></td>
        <td class="mono ${r.ev > 0 ? 'green b' : 'rose'}">${r.ev === null ? '<span class="muted">1 book</span>' : `${r.ev >= 0 ? '+' : ''}${(r.ev * 100).toFixed(1)}%`}</td>
        <td class="mono sky">${r.modelP !== null ? pct(r.modelP) : '—'}</td>
        <td class="xs"><details><summary class="muted">${r.nBooks} ▾</summary>${r.prices.map(p => `<span class="badge s-unverified mono" style="margin:.15rem .2rem 0 0">${esc(p.title)} ${fmtOdds(p.price)}</span>`).join('')}</details></td>
        <td class="mono">${r.stake ? '$' + r.stake : '—'}</td>
        <td></td></tr>`).join('')}</tbody></table></div></details>`;
  }).join('');
}
function trackFirst(id) {
  const r = FS.rows.find(x => x.id === id);
  if (!r || tracked(id)) return;
  STORE.bets.unshift({ id: newBetId(), src: id, kind: 'prop', sport: r.sport, sportKey: r.sportKey, eventId: r.eventId, label: r.label, start: r.start, home: r.home, away: r.away,
    pick: `${r.player} · ${r.mLabel}`, player: r.player, market: r.market, line: null, side: 'Yes', alt: false,
    book: r.book, bookKey: r.bookKey, price: r.price, stake: r.stake || 0, pWin: r.pWin, pLose: r.pLose, ev: r.ev, placedAt: new Date().toISOString(), status: 'open', close: null });
  save(); renderFirst(); renderTracker();
}
function bindFirst() {
  const f = () => STORE.fs, sr = () => { save(); renderFirst(); };
  $('fsKey').addEventListener('change', e => { STORE.ol.key = e.target.value.trim(); save(); renderFirst(); renderOutliersControls(); });

  $('fsOnlyPos').addEventListener('change', e => { f().onlyPos = e.target.checked; sr(); });
  for (const [id, k] of [['fsMinEV', 'minEV'], ['fsMinBooks', 'minBooks']]) $(id).addEventListener('change', e => { const v = num(e.target.value); if (v !== null) f()[k] = v; sr(); });
  $('fsSearch').addEventListener('input', e => { f().q = e.target.value; save(); renderFirst(); });
  $('fsScanBtn').addEventListener('click', () => scanFirst(false));
  $('fsRefreshBtn').addEventListener('click', () => scanFirst(true));
  const onTrack = e => { const b = e.target.closest('[data-fstrack]'); if (b) trackFirst(b.dataset.fstrack); };
  $('fsBest').addEventListener('click', onTrack); $('fsBody').addEventListener('click', onTrack);
}

/* =====================================================================
   AUTO-FILL SPORTSBOOK LINES into Player props / Prop finder (NBA + NFL)
   For each model prop: the main line most books post, then the best Over and best Under
   price at that line (book names kept). Anytime TD: best "Yes" price. Manual entries win.
   ===================================================================== */
const MODEL_TO_ODDS = Object.fromEntries([...Object.entries(MKT_META), ...Object.entries(MKT_META_NHL)].filter(([, m]) => m.model).map(([k, m]) => [m.model, k]));
const AF = { at: {}, busy: false, msg: '', evList: {} };
async function oddsEventList(sport) {
  const c = AF.evList[sport];
  if (c && Date.now() - c.t < 10 * 60e3) return c.list;
  const list = await olOddsGet(`${OL_SPORTS[sport].key}/events`, {}, 600);   // free call (shared with Prop Outliers)
  AF.evList[sport] = { t: Date.now(), list };
  return list;
}
function matchOddsEvent(ev, list) { return glMatch(ev, list)?.oe || null; }
function mainLineQuotes(g) {
  const q = g.quotes.filter(x => !x.alt && x.line !== null);
  if (!q.length) return null;
  const books = new Map();
  for (const x of q) { const k = String(x.line); if (!books.has(k)) books.set(k, new Set()); books.get(k).add(x.book); }
  const line = +[...books.entries()].sort((a, b) => b[1].size - a[1].size)[0][0];
  const at = q.filter(x => x.line === line);
  const best = side => at.filter(x => new RegExp(`^${side}$`, 'i').test(x.side)).sort((a, b) => payout(b.price) - payout(a.price))[0] || null;
  return { line, over: best('over'), under: best('under'), nBooks: books.get(String(line)).size };
}
// Book names often differ from ESPN's ("Cameron"/"Cam", "Herbert"/"Herb", "Nicolas"/"Nic"):
// match exact → same last name + first initial → unique last name (within this game & market).
function playerIndex(groups) {
  const idx = new Map();
  for (const g of groups.values()) {
    const n = normName(g.player), parts = n.split(' '), last = parts.slice(-1)[0], fi = parts[0]?.[0] || '';
    for (const k of [`x|${n}|${g.base}`, `li|${last}|${fi}|${g.base}`, `l|${last}|${g.base}`]) { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(g); }
  }
  return (name, base) => {
    const n = normName(name), parts = n.split(' '), last = parts.slice(-1)[0], fi = parts[0]?.[0] || '';
    for (const k of [`x|${n}|${base}`, `li|${last}|${fi}|${base}`, `l|${last}|${base}`]) { const hit = idx.get(k); if (hit?.length === 1) return hit[0]; }
    return null;
  };
}
const AF_LADDER = { nba_20: 19.5, nba_30: 29.5 };   // "20+ / 30+ points" = Over 19.5 / 29.5 on the points ladder
async function autoFillLines(sport, force = false, only = null) {
  if (!hasOdds() || !OL_SPORTS[sport] || !SPORTS[sport].props) return 0;
  if (AF.busy) { AF.pending = true; AF.pendingOnly = AF.pendingOnly === undefined ? only : AF.pendingOnly && AF.pendingOnly === only ? only : null; return 0; }
  const ttl = ttlMin(sport) * 60e3, now = Date.now();
  AF.evAt ||= {}; AF.miss ||= {};
  // only games not filled recently (each game has its own timer, so games loaded later still get filled)
  // `only` = one game is open (Simulator): fetch just that game's props, not the whole slate
  // automatic loads only cover games starting soon (NHL within 12 h, NFL within 48 h; NBA the whole slate); Refresh book lines / an open game loads any game
  const soonMs = sport === 'NBA' ? Infinity : (sport === 'NFL' ? 48 : 12) * 3600e3;   // NBA: whole slate, as before
  const sims = [...APP.simCache.values()].filter(x => x.ev.sport === sport && (!only || x.ev.eventId === only) && x.gate.players && x.players.length && x.ev.state === 'pre' &&
    (force || only || new Date(x.ev.start).getTime() - now < soonMs) &&
    (force || !AF.evAt[`${sport}:${x.ev.eventId}`] || now - AF.evAt[`${sport}:${x.ev.eventId}`] > ttl));
  if (!sims.length) return 0;
  AF.busy = true; AF.msg = 'Loading sportsbook lines…'; renderAfStatus();
  let filled = 0, games = 0, errs = 0, notPosted = 0, unmatchedGames = 0, noBoard = 0;
  try {
    const list = await oddsEventList(sport);
    const need = [...new Set(sims.flatMap(x => x.players.map(r => MODEL_TO_ODDS[r.market]).filter(Boolean)))];
    if (sport === 'NBA' && sims.some(x => x.players.some(r => r.market in AF_LADDER))) need.push('player_points_alternate');   // 20+/30+ points = Over 19.5/29.5 on the alternate ladder
    const cache = olCacheLoad();
    const covers = mk => need.every(m => String(mk || '').split(',').includes(m));
    for (const sim of sims) {
      const oe = matchOddsEvent(sim.ev, list);
      if (!oe) { unmatchedGames++; for (const r of sim.players) AF.miss[r.id] = 'game not on sportsbooks yet'; AF.evAt[`${sport}:${sim.ev.eventId}`] = Date.now(); continue; }
      let entry = OL.data.get(oe.id);
      if (entry && !(Date.now() - entry.t < ttl && covers(entry.mk || need.join(',')))) entry = null;
      const c = cache[oe.id];
      if (!entry && !force && c && covers(c.mk) && Date.now() - c.t < ttl) entry = { data: c.data, t: c.t };
      if (!entry) {
        try {
          const data = await olOddsGet(`${OL_SPORTS[sport].key}/events/${oe.id}/odds`, { ...bookParams(), markets: need.join(','), oddsFormat: 'american' }, force ? 60 : Math.max(60, Math.min(1800, ttlMin(sport) * 60)));
          entry = { data, t: Date.now() };
          cache[oe.id] = { t: entry.t, mk: need.join(','), bk: STORE.ol.books, data };
        } catch (e) { errs++; AF.evAt[`${sport}:${sim.ev.eventId}`] = Date.now(); if (/401|429/.test(e.message)) { AF.msg = e.message; break; } continue; }
      }
      games++;
      AF.evAt[`${sport}:${sim.ev.eventId}`] = Date.now();
      const groups = buildGroups(entry.data, sport), find = playerIndex(groups);
      if (!groups.size) {   // nothing posted for this game yet (common early in the day): say so, retry on the next refresh
        noBoard++;
        for (const r of sim.players) if (!STORE.tdBook[r.id] && !STORE.propBook[r.id]) AF.miss[r.id] = 'books haven\'t posted player props for this game yet (usually up by the afternoon) · retries every ' + ttlMin(sport) + ' min';
        continue;
      }
      for (const r of sim.players) {
        // 20+ / 30+ points → best Over 19.5 / 29.5 from the points ladder
        if (r.market in AF_LADDER) {
          const L0 = AF_LADDER[r.market];
          if (STORE.tdBook[r.id] && !STORE.tdAuto?.[r.id]) continue;
          const g = find(r.name, 'player_points');
          const o = g?.quotes.filter(x => /^over$/i.test(x.side) && x.line === L0).sort((a, b) => payout(b.price) - payout(a.price))[0];
          if (o) { lhRecord(r.id, sim.ev.start, { price: o.price }); STORE.tdBook[r.id] = o.price; (STORE.tdAuto ||= {})[r.id] = { book: o.title, n: new Set(g.quotes.filter(x => x.line === L0 && /^over$/i.test(x.side)).map(x => x.book)).size }; delete AF.miss[r.id]; filled++; }
          else {
            if (STORE.tdAuto?.[r.id]) { delete STORE.tdBook[r.id]; delete STORE.tdAuto[r.id]; }   // line was pulled: drop the old auto price
            const lines = g ? [...new Set(g.quotes.filter(x => /^over$/i.test(x.side)).map(x => x.line))].sort((a, b) => a - b) : [];
            AF.miss[r.id] = !g ? 'player not posted by the books' : `books have no ${Math.ceil(L0)}+ (O ${L0}) line · posted: ${lines.slice(0, 5).join(', ')}${lines.length > 5 ? '…' : ''}`;
            notPosted++;
          }
          continue;
        }
        const base = MODEL_TO_ODDS[r.market];
        if (!base) continue;
        const g = find(r.name, base);
        if (!g) { AF.miss[r.id] = 'not posted by the books'; notPosted++; continue; }
        if (r.binary) {
          if (STORE.tdBook[r.id] && !STORE.tdAuto?.[r.id]) continue;               // manual price wins
          const yes = g.quotes.filter(x => /^yes$/i.test(x.side)).sort((a, b) => payout(b.price) - payout(a.price))[0];
          if (yes) { lhRecord(r.id, sim.ev.start, { price: yes.price }); STORE.tdBook[r.id] = yes.price; (STORE.tdAuto ||= {})[r.id] = { book: yes.title, n: new Set(g.quotes.map(x => x.book)).size }; delete AF.miss[r.id]; filled++; }
          continue;
        }
        const cur = STORE.propBook[r.id];
        if (cur && cur.auto !== true) continue;                                    // manual entry wins
        const m = mainLineQuotes(g);
        if (!m || (!m.over && !m.under)) { AF.miss[r.id] = 'only alternate lines posted'; notPosted++; continue; }
        lhRecord(r.id, sim.ev.start, { line: m.line, over: m.over?.price ?? null, under: m.under?.price ?? null });
        STORE.propBook[r.id] = { line: m.line, over: m.over?.price ?? null, under: m.under?.price ?? null,
          overBook: m.over?.title || '', underBook: m.under?.title || '', nBooks: m.nBooks, auto: true, t: entry.t };
        delete AF.miss[r.id];
        filled++;
      }
    }
    olCacheSave(cache); lhSave();
    AF.at[sport] = Date.now();
    AF.msg = errs && !games ? AF.msg || 'Could not load sportsbook lines.'
      : `Sportsbook lines filled for ${filled} props across ${games} game${games === 1 ? '' : 's'}${noBoard ? ` · ${noBoard} game${noBoard === 1 ? '' : 's'} with no player props posted yet (retrying every ${STORE.ol.ttl} min)` : ''}${notPosted ? ` · ${notPosted} props not posted by the books (usually bench players)` : ''}${unmatchedGames ? ` · ${unmatchedGames} game(s) not listed by the books yet` : ''} · ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${OL.credits !== null ? ` · ${OL.credits} credits left` : ''}`;
    save();
  } catch (e) { AF.msg = e.message; }
  finally { AF.busy = false; }
  renderAfStatus();
  if (AF.pending) { const o = AF.pendingOnly; AF.pending = false; AF.pendingOnly = undefined; setTimeout(() => autoFillSoon(false, o), 50); }
  return filled;
}
function renderAfStatus() {
  const txt = !hasOdds() ? 'Add your Odds API key on the Prop outliers tab to auto-fill book lines and odds.' : AF.msg;
  for (const id of ['pfAutoMsg', 'propsAutoMsg', 'tdAutoMsg', 'td30AutoMsg']) if ($(id)) $(id).textContent = txt || '';
}
// Re-draw every table that shows book prices from what's stored now (cheap; no re-simulation).
function refreshPlayerViews() {
  const sim = APP.simCache.get(`${APP.sport}:${APP.eventId}`);
  if (sim) renderPlayerTabs(sim);
  if (APP.view === 'props') renderPropFinder();
  renderAfStatus();
}
let afTimer = null;
function autoFillSoon(force = false, only) {
  clearTimeout(afTimer);
  afTimer = setTimeout(async () => {
    if (!OL_SPORTS[APP.sport]) return;
    if (APP.view === 'breakdown') return;      // Sim Breakdown never spends odds-API credits
    if (APP.view === 'props') refreshAllSims();
    // a single game open in the Simulator → only that game; Prop Finder and the rest → the whole slate
    await autoFillLines(APP.sport, force, only !== undefined ? only : APP.view === 'sim' ? APP.eventId : null);
    refreshPlayerViews();   // redraw even when nothing filled, so each empty box shows why
  }, 300);
}
