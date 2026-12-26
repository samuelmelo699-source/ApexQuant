// GENERATED from index.html by tools/build-ue-rules.mjs. Don't edit: change the rule in index.html and run the tool.
const UE = { fresh: {}, tempo: {}, wantFresh: null };
let S = { lines: {}, log: [] };
const ueSt = () => S;
export const useState = s => { S = s; UE.fresh = {}; };
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const signed = (x, d = 1) => `${x >= 0 ? '+' : ''}${x.toFixed(d)}`;
function normCdf(x) { // Abramowitz-Stegun 26.2.17, |err| < 7.5e-8
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804 * Math.exp(-x * x / 2);
  const p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}
function invNorm(p) { let lo = -8, hi = 8; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; normCdf(m) < p ? lo = m : hi = m; } return (lo + hi) / 2; }
const implied = o => { const n = +o; return !n ? null : n > 0 ? 100 / (n + 100) : -n / (-n + 100); };
const fmtOdds = o => (o === null || o === undefined || !Number.isFinite(+o)) ? '—' : (Math.round(o) > 0 ? `+${Math.round(o)}` : `${Math.round(o)}`);
const SHARP_SET = 'draftkings,fanduel,betmgm,williamhill_us,espnbet,fanatics,betrivers,bovada,betonlineag,pinnacle';
const UE_CFG = {
  FIBA: { label: 'EuroLeague', icon: '🇪🇺', min: 40, per: 4, plen: 10, ot: 5, inf: [7, 11], blowHome: 18, blowRoad: 20, dead: 4, deadQ4: false, buf: 5.0, sdK: 2.9, K: 20, last: 10 },
  // college blowouts: from the 2nd half's first minute on, never the ones already there at halftime (owner, Dec 24 2026; see ueEval)
  NCAA: { label: 'NCAA', icon: '🎓', blowMinEl: 21, bleedMinEl: 30, min: 40, per: 2, plen: 20, ot: 5, inf: [8, 12], infLow: [12, 16], blowHome: 18, blowRoad: 20, dead: 7, deadQ4: false, buf: 5.0, sdK: 3.0, K: 24, last: 8 },
  // women's college (owner, Dec 3 2026): 4 × 10-min quarters; same college rules as the men (tier rule, home/road blowout, deadlock)
  WNCAA: { label: 'NCAA W', icon: '🎓', take: 0.60, blowMinEl: 21, noBleed: true, min: 40, per: 4, plen: 10, ot: 5, inf: [8, 12], infLow: [12, 16], blowHome: 18, blowRoad: 20, dead: 7, deadQ4: false, buf: 5.0, sdK: 2.9, K: 24, last: 10 },
  // NBA retune (owner, Dec 14 2026): TAKE at 60%, inflation +14…+20, blowout 25+ at the half / 22+ entering the 4th, deadlock ≤12 in
  // the 4th, buffer 8.0, under % capped at 75% (70% after a 110+ point 1st half), pace bleed capped at 6% in deep-bench garbage time
  // (25+ lead, last 4 min). `foul` keeps the late-foul allowance on the old ≤8 margin, so only the trap widened.
  NBA:  { label: 'NBA', icon: '🏀', take: 0.60, pCap: 0.75, pCapHot: 0.70, hotHalf: 110, garbLead: 25, garbMin: 4, garbBleed: 0.06, foul: 8,
          min: 48, per: 4, plen: 12, ot: 5, inf: [14, 20], blowMinEl: 99, bleedMinEl: 0, blowHT: 25, blow4: 22, dead: 12, deadQ4: true, buf: 8.0, sdK: 3.1, K: 24, last: 12 }
};
const UE_HIGH_MAJOR = new Set(['2', '4', '7', '8', '23']);
function ueProf(lg, x) {
  x = clamp(x, 0, 1);
  if (lg === 'NCAA') return x <= 0.5 ? 0.95 * x : 0.475 + 1.05 * (x - 0.5);
  // women's college (owner, Dec 11 2026, from the TAKE NOW log: 2nd halves scored ~20% more than 1st halves): quarters 23.5 / 23.5 / 25.5 / 27.5%
  if (lg === 'WNCAA') return x <= 0.5 ? 0.94 * x : x <= 0.75 ? 0.47 + 1.02 * (x - 0.5) : 0.725 + 1.10 * (x - 0.75);
  if (lg === 'FIBA') return x <= 0.75 ? 0.98 * x : 0.735 + 1.06 * (x - 0.75);
  return x;
}
const UE_RATE_SD = 0.3, UE_TAKE = 0.57,   // per league `take` in UE_CFG overrides (owner, Dec 8 2026: NCAA W 60%)
 UE_WATCH = 0.54, UE_TRAP_CAP = 0.539, UE_POLL_S = 3, UE_EURO_MS = 120e3;
const UE_ODDS_S = 120, UE_ODDS_KEY = { NBA: 'basketball_nba', NCAA: 'basketball_ncaab', WNCAA: 'basketball_wncaab', FIBA: 'basketball_euroleague' };
const ueUpHalf = x => { const f = Math.floor(x); return x <= f + 0.5 ? f + 0.5 : f + 1.5; };   // smallest x.5 ≥ x
function ueClock(lg, period, clockLeft, state) {
  const C = UE_CFG[lg]; let el, rem;
  if (state === 'post') return { el: C.min, rem: 0, ot: period > C.per };
  if (!period) return { el: 0, rem: C.min, ot: false };
  const left = clamp(clockLeft ?? 0, 0, period > C.per ? C.ot : C.plen);
  if (period <= C.per) { el = (period - 1) * C.plen + (C.plen - left); rem = C.min - el; }
  else { el = C.min + (period - C.per - 1) * C.ot + (C.ot - left); rem = left; }
  return { el, rem, ot: period > C.per };
}
const ueParseClock = s => { const t = String(s || '').trim(), sec = t.match(/^:?(\d{1,2}\.\d+)$/) || t.match(/^:(\d{1,2})$/); if (sec) return +sec[1] / 60;   // ESPN's NBA clock under a minute is "23.8": seconds, not 23 minutes
  const m = t.match(/(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?/); return m ? +m[1] + (+(m[2] || 0)) / 60 : null; };
function ueEval(g, opt) {   // opt.noWait: ignore blowMinEl (the shadow log's "would it have been a TAKE at halftime?" read)
  const C = UE_CFG[g.lg], st = ueSt(), L = st.lines[g.id] || {};
  const live = num(L.live) ?? g.liveAuto?.line ?? null, pre = num(L.pre) ?? g.pre ?? null, price = num(L.price) ?? (num(L.live) == null ? g.liveAuto?.under : null) ?? -110;
  const { el, rem, ot } = ueClock(g.lg, g.period, g.clock, g.state);
  const pts = (g.hs || 0) + (g.as || 0), margin = Math.abs((g.hs || 0) - (g.as || 0));
  const out = { g, live, pre, price, el, rem, ot, pts, margin, trig: [], traps: [], notes: [] };
  if (g.state !== 'in' || el < 1) { out.status = g.state === 'post' ? 'FINAL' : 'PRE'; return out; }
  const pace = pts / el, prePace = pre ? pre / C.min : null;
  // no pre-game total = no model (Dec 3 2026: Jazz–Blazers 15–10 in the 1st read as a 149-point game, 99.9% under 217.5);
  // early pace alone says almost nothing, so wait for the opener (ESPN pickcenter / Odds API) instead of guessing
  if (!pre) { Object.assign(out, { pace, raw: pts + pace * rem, status: 'NOPRE' }); out.notes.push('Waiting for the pre-game total'); return out; }
  const secondHalf = el >= C.min / 2 - 1e-6, enter4 = el >= C.min * 0.75 - 1e-6, inQ4 = C.per === 4 ? (g.period >= 4) : secondHalf;
  // triggers
  const delta = live != null && pre != null ? live - pre : null;
  const homeLeads = (g.hs || 0) > (g.as || 0), leadConf = homeLeads ? g.hc : g.ac;
  const tier1 = !/NCAA/.test(g.lg) || g.sim || UE_HIGH_MAJOR.has(String(leadConf));
  const band = tier1 ? C.inf : C.infLow;
  if (delta != null && delta >= band[0] && delta <= band[1]) out.trig.push({ k: 'inf', t: `Peak Inflation Fade ${signed(delta)}` });
  const blowThr = g.lg === 'NBA' ? (enter4 ? C.blow4 : C.blowHT) : homeLeads ? C.blowHome : C.blowRoad;
  // College (owner, Dec 24 2026): a blowout counts as soon as it forms after halftime (first look, Dec 3–23: 53-20); one that was already a
  // bet at halftime (its shadow row is from before blowMinEl) is skipped for the whole game (28-30, and 8-6 when taken later). NBA: shadow only.
  const blowHT = !!C.blowMinEl && el >= C.blowMinEl && (st.shadow || []).some(x => x.id === g.id && x.el < C.blowMinEl);
  const blowEarly = !opt?.noWait && !!C.blowMinEl && (el < C.blowMinEl || blowHT);
  out.blowWait = tier1 && secondHalf && margin >= blowThr && blowEarly;
  const blow = tier1 && secondHalf && margin >= blowThr && !blowEarly;
  if (tier1 && secondHalf && margin >= blowThr && blowEarly) out.notes.push(`Blowout +${margin}: ${g.lg === 'NBA' ? 'NBA blowouts alone are only tracked, needs an inflation spike too' : blowHT ? 'was already a blowout bet at halftime, those win about half the time: skipped' : 'halftime blowouts are only tracked, plays start once the 2nd half is under way'}`);
  if (blow) out.trig.push({ k: 'blow', t: `${enter4 ? 'Entering 4Q' : g.lg !== 'NBA' && el >= 21 ? '2nd-half' : 'Halftime'} Blowout +${margin}${g.lg === 'NBA' ? '' : homeLeads ? ' (home)' : ' (road)'}` });
  if (!tier1) out.notes.push('Lower-tier: blowout rule off, needs a +12 spike');
  else if (g.lg !== 'NBA' && secondHalf && !homeLeads && margin >= C.blowHome && margin < C.blowRoad) out.notes.push(`Road lead +${margin}: needs 20+`);
  // pace bleed: a blowout's 2nd half slows down (bench minutes, clock running, no fouling)
  // the bleed keeps its own start (bleedMinEl), so the wait only removes the trigger and never moves the model's number
  const bleedOn = blow || (out.blowWait && el >= (C.bleedMinEl ?? C.blowMinEl));
  let bleed = bleedOn && !C.noBleed ? Math.min(0.12, 0.06 + 0.004 * (margin - blowThr)) : 0;
  // NBA deep-bench garbage time: the end of the bench still plays at a normal pace, so the bleed is capped
  if (bleed && C.garbLead && margin >= C.garbLead && rem <= C.garbMin) { bleed = Math.min(bleed, C.garbBleed); out.notes.push(`Garbage time (+${margin}, last ${C.garbMin} min): pace bleed capped at ${Math.round(C.garbBleed * 100)}%`); }
  const raw = pts + pace * rem, rawAdj = pts + pace * rem * (1 - bleed);
  // model (recalibrated Dec 3 2026: it read slow starts as slow games, e.g. 82% under at 12-13 eight minutes in):
  // games don't score evenly — college 2nd halves and last quarters run hotter (bonus, fouls) — so the pre-game total is
  // spread over the clock with the league's scoring profile (`ueProf`), and the live pace only moves the rest of the game
  // by how far the score is ahead/behind that profile, trusted el/(el+K) (K = 20–24 min: early pace is mostly noise)
  const FD = C.foul ?? C.dead, lateF = margin <= FD + 3 && rem <= 3 && rem > 0 ? Math.min(6, 2 + (FD + 3 - margin)) : 0;   // late fouls when it's close
  const late = lateF;
  let w = 1, rate, ratio = null, expNow = null;
  if (pre) {
    w = el / (el + C.K);
    expNow = ot ? pre : pre * ueProf(g.lg, el / C.min);
    ratio = clamp(pts / Math.max(1, expNow), 0.5, 1.6);
    const remPre = ot ? rem * pre / C.min : pre - expNow;
    rate = rem > 0 ? remPre / rem * (1 + w * (ratio - 1)) * (1 - bleed) : 0;
  } else rate = pace * (1 - bleed);
  const proj = pts + rate * rem + late;
  // spread: shot-making luck (sdK × √min) plus not knowing the true pace for the rest of the game (UE_RATE_SD × min)
  const sd = Math.sqrt(C.sdK ** 2 * Math.max(rem, 0.6) + (UE_RATE_SD * rem) ** 2);
  // buffer reference (owner, Dec 4 2026: "wait for 287.5, that's not correct" — 76ers–Hawks 11–5 at Q1 9:16): the raw pace
  // (16 pts in 2.7 min = 5.85/min) projected 281, so the 6.5-pt buffer wanted 287.5. Early pace is noise, so the buffer is
  // measured against the same trusted projection as the model (pace weighted el/(el+K) against the pre-game total); by the
  // 4th quarter the two are almost the same. Without a pre-game total it stays the raw pace.
  const bufRef = pre ? proj - late : rawAdj;
  Object.assign(out, { pace, prePace, delta, raw, rawAdj, bufRef, bleed, w, rate, ratio, expNow, late, proj, sd, secondHalf, enter4 });
  // traps
  const deadlock = ot || (C.deadQ4 ? inQ4 : secondHalf) && margin <= C.dead;
  if (deadlock) out.traps.push({ k: 'dead', t: ot ? 'DEADLOCK: overtime' : `DEADLOCK: margin ${margin} ≤ ${C.dead}` });
  if (live != null) {
    out.cushion = live - bufRef;
    if (out.cushion < C.buf) out.traps.push({ k: 'buf', t: `ZERO BUFFER: cushion ${signed(out.cushion)} < ${C.buf}` });
    let p = normCdf((Math.floor(live) + (live % 1 ? 0.5 : -0.5) - proj) / sd);   // under = final ≤ line − 0.5
    if (live % 1 === 0) { const push = normCdf((live + 0.5 - proj) / sd) - normCdf((live - 0.5 - proj) / sd); p = p / Math.max(0.01, 1 - push); }
    out.pRaw = p;
    // NBA ceiling (owner, Dec 14 2026): never above 75%, 70% after a 110+ point 1st half (hot halves don't cool as much as the math says)
    if (C.pCap) {
      const h1 = g.period >= 3 && (g.hq?.length >= 2) && (g.aq?.length >= 2) ? (g.hq[0] || 0) + (g.hq[1] || 0) + (g.aq[0] || 0) + (g.aq[1] || 0) : null;
      const cap = h1 != null && h1 >= C.hotHalf ? C.pCapHot : C.pCap;
      if (p > cap) { p = cap; out.capped = cap; out.h1 = h1; }
    }
    out.p = out.traps.length ? Math.min(p, UE_TRAP_CAP) : p;
  }
  // wait-for line: the lowest x.5 total that clears 57% and the buffer (a deadlock can't be fixed by the line)
  const TK = C.take ?? UE_TAKE; out.take = TK;
  const need57 = proj + invNorm(TK) * sd + 0.5, needBuf = bufRef + C.buf;
  out.wait = deadlock ? null : ueUpHalf(Math.max(need57, needBuf));
  out.status = live == null ? 'NOLINE' : out.traps.length || out.p < UE_WATCH ? 'TRAP' : out.p >= TK && out.trig.length ? 'TAKE' : 'WATCH';
  if (out.status === 'WATCH' && out.p >= TK && !out.trig.length) out.notes.push(`${Math.round(TK * 100)}%+ but no trigger yet`);
  // 🧊 fresh-line check (owner, Dec 20 2026: "take now U151.5 … I check 4-5 books right then and it's 146.5"): the live total comes
  // through the 2-min shared cache, so a TAKE NOW on the books' auto line counts only once a fresh pull (ueFreshPull, ≈1 credit,
  // only for games about to flip) confirms it at that number; until then the card says "checking the line".
  const now = Date.now(), f = UE.fresh?.[g.id], auto = num(L.live) == null && g.liveAuto?.line != null;
  if (g.liveAuto?.t) out.age = Math.max(0, Math.round((now - g.liveAuto.t) / 1000));
  if (out.status === 'TAKE' && auto && !g.sim && st.mode !== 'sim' && !opt?.noWait && !st.log.some(x => x.id === g.id)) {
    if (!(f && now - f.at < UE_FRESH_MS && f.line === live) || (UE.shWait && now - UE.shWait < 15e3 && out.trig.every(x => x.k === 'blow'))) { out.status = 'WATCH'; out.checking = true; out.notes.push('Checking the live line at the books before TAKE NOW…'); (UE.wantFresh ||= new Set()).add(g.lg); }
    else out.fresh = true;
  }
  if (f && f.old != null && f.line < f.old - 0.25 && now - f.at < 5 * 60e3 && out.status !== 'TAKE') {   // the stale line was higher than the books' real one
    out.moved = f; out.notes.push(`Line moved ${f.old} → ${f.line} at the books${out.wait != null && f.line < out.wait ? `, below the wait-for line ${out.wait}` : ''}: pass`);
  }
  return out;
}
const UE_PPP = { NBA: 1.14, NCAA: 1.03, WNCAA: 0.93, FIBA: 1.1 };
function ueTempo(e) {
  const C = UE_CFG[e.g.lg], ppp = UE_PPP[e.g.lg] || 1.05;
  if (!(e.el >= 1) || !(e.pts > 0)) return null;
  const poss = e.pts / ppp, spp = e.el * 60 / poss, ppm = poss / e.el;
  const expSpp = e.pre ? C.min * 60 / (e.pre / ppp) : null;
  return { ap: (e.g.as || 0) / e.el, hp: (e.g.hs || 0) / e.el, spp, ppm, expSpp };
}
function ueBoard(boards, lg) {
  const out = [];
  const seen = new Set();
  for (const b of boards) for (const ev of b?.events || []) {
    if (seen.has(ev.id)) continue; seen.add(ev.id);   // a game can show up in both days' boards
    const c = ev.competitions?.[0]; if (!c) continue;
    const H = (c.competitors || []).find(x => x.homeAway === 'home'), A = (c.competitors || []).find(x => x.homeAway === 'away'); if (!H || !A) continue;
    const st = ev.status || c.status || {}, state = st.type?.state || 'pre';
    const ou = c.odds?.[0]?.overUnder;
    out.push({ id: `${lg}:${ev.id}`, lg, state, start: c.date || ev.date, period: st.period || 0, clock: state === 'in' ? ueParseClock(st.displayClock) : null,
      detail: st.type?.shortDetail || '', half: /half/i.test(st.type?.name || st.type?.description || ''),
      h: H.team?.shortDisplayName || H.team?.displayName, a: A.team?.shortDisplayName || A.team?.displayName, ha: H.team?.abbreviation, aa: A.team?.abbreviation, hf: H.team?.displayName, af: A.team?.displayName, hc: H.team?.conferenceId != null ? String(H.team.conferenceId) : null, ac: A.team?.conferenceId != null ? String(A.team.conferenceId) : null,
      hs: num(H.score), as: num(A.score), hq: (H.linescores || []).map(x => num(x.value)), aq: (A.linescores || []).map(x => num(x.value)),
      pre: typeof ou === 'number' ? ou : null });
    ueFixClock(out[out.length - 1]);
  }
  return out;
}
function ueFixClock(g) {
  const C = UE_CFG[g.lg]; if (g.state !== 'in' || !C || g.period < 2 || g.period > C.per) return g;
  const gone = C.plen - (g.clock ?? 0), n = g.period - 1; if (gone <= 0) return g;
  const known = g.hq.length >= n && g.aq.length >= n, sum = q => q.slice(0, n).reduce((a, x) => a + (x || 0), 0);
  const since = known ? (g.hs || 0) + (g.as || 0) - sum(g.hq) - sum(g.aq) : null;
  if ((g.half && n * C.plen === C.min / 2) || (gone >= 4 && since != null && since <= 2)) { g.clock = C.plen; g.clockFix = 1; }
  return g;
}
const ueTok = n => new Set(String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ')
  .split(/\s+/).map(w => w === 'st' ? 'state' : w).filter(w => w.length > 2 && !/^(fc|bc|kk|bk|club|basket|basketball|the|university|and|men|women|mens|womens)$/.test(w)));
const ueSim = (a, b) => { const A = ueTok(a), B = ueTok(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return 2 * n / (A.size + B.size); };
const UE_NAME_MIN = 0.6;
function ueFindEv(list, g, tip = Date.parse(g.start)) {
  let best = null, bs = 0;
  for (const e of Array.isArray(list) ? list : []) {
    if (!(Math.abs(Date.parse(e.commence_time) - tip) < 8 * 3600e3)) continue;
    const h = g.hf || g.h, a = g.af || g.a;
    const s1 = Math.min(ueSim(e.home_team, h), ueSim(e.away_team, a)), s2 = Math.min(ueSim(e.home_team, a), ueSim(e.away_team, h));
    const sc = Math.max(s1, s2); if (sc >= UE_NAME_MIN && sc > bs) { bs = sc; best = e; }
  }
  return best;
}
function ueTotals(ev) {
  const lines = [];
  for (const bk of ev.bookmakers || []) {
    const m = (bk.markets || []).find(x => x.key === 'totals'); if (!m) continue;
    const by = new Map(); for (const o of m.outcomes || []) { if (o.point == null) continue; const x = by.get(o.point) || {}; x[/^over$/i.test(o.name) ? 'o' : 'u'] = o.price; by.set(o.point, x); }
    let best = null; for (const [pt, x] of by) { if (x.o == null || x.u == null) continue; const d = Math.abs(implied(x.o) - implied(x.u)); if (!best || d < best.d) best = { pt, u: x.u, o: x.o, d }; }
    if (best) lines.push({ pt: best.pt, u: best.u, o: best.o, bk: bk.title || bk.key, key: bk.key, t: Date.parse(bk.last_update || '') || null });
  }
  if (!lines.length) return null;
  const pts = lines.map(x => x.pt).sort((a, b) => a - b), med = pts[Math.floor((pts.length - 1) / 2)];
  const at = lines.filter(x => x.pt === med).sort((a, b) => b.u - a.u)[0], ao = lines.filter(x => x.pt === med && x.o != null).sort((a, b) => b.o - a.o)[0];
  return { line: med, under: at.u, over: ao?.o ?? null, overBook: ao?.bk ?? null, book: at.bk, books: lines.length, t: Math.max(...lines.map(x => x.t || 0)) || Date.now() };
}
const UE_FRESH_MS = 30e3, UE_FRESH_GAP = 90e3, UE_FRESH_LG = 30e3, UE_FRESH_MAX_H = 40;   // fresh = pulled ≤30 s ago; ≤1 per game per 90 s, per league per 30 s, 40 per league per hour
function ueLogRow(e, now) {
  return { id: e.g.id, lg: e.g.lg, m: `${e.g.a} @ ${e.g.h}`, line: e.live, price: e.price, p: +e.p.toFixed(3), trig: e.trig.map(x => x.k).join('+'), at: now, score: e.pts, el: +e.el.toFixed(1), y: null, la: e.age ?? null, fc: e.fresh ? 1 : 0,
    // for the next review (owner, Dec 11 2026): lead size, which side leads, both conferences (ESPN ids)
    mg: e.margin, ld: (e.g.hs || 0) > (e.g.as || 0) ? 'h' : (e.g.hs || 0) < (e.g.as || 0) ? 'a' : '', hc: e.g.hc ?? null, ac: e.g.ac ?? null,
    ...(T => T ? { ap: +T.ap.toFixed(2), hp: +T.hp.toFixed(2), sp: +T.spp.toFixed(1), xs: T.expSpp ? +T.expSpp.toFixed(1) : null } : {})(ueTempo(e)),
    ...(P => P?.a && P?.h ? { as: +P.a.s.toFixed(1), hs2: +P.h.s.toFixed(1) } : {})(UE.tempo?.[e.g.id]) };
}
function ueShadowRow(e, now) {
  const g = e.g; return { id: g.id, lg: g.lg, m: `${g.a} @ ${g.h}`, line: e.live, price: e.price, p: +e.p.toFixed(3), trig: e.trig.map(x => x.k).join('+'), at: now, score: e.pts, el: +e.el.toFixed(1), y: null, mg: e.margin, ld: (g.hs || 0) > (g.as || 0) ? 'h' : 'a', hc: g.hc ?? null, ac: g.ac ?? null };
}
function ueAlertItem(e, step = 0) {   // shared with the server watcher
  const g = e.g, C = UE_CFG[g.lg] || {}, clk = g.detail || '';
  return { id: `ue:${g.id}${step ? ':' + step : ''}`, g: g.id, p: +e.p.toFixed(3), sport: g.lg, kind: 'ue', url: '/?view=ue',
    d: { game: `${g.a} @ ${g.h}`, lg: C.label || g.lg, bet: `UNDER ${e.live}${e.price != null ? ' (' + fmtOdds(e.price) + ')' : ''}`, proj: e.proj != null ? e.proj.toFixed(1) : '', score: `${g.as}–${g.hs}`, clock: clk, trig: e.trig.map(x => x.t || x.k).join(', '), age: e.age != null ? `${e.age} s old${e.fresh ? ', just checked' : ''}` : '' },
    title: `🟢 TAKE NOW · UNDER ${e.live}${e.price != null ? ' (' + fmtOdds(e.price) + ')' : ''}`,
    body: `${g.a} @ ${g.h} · ${C.label || g.lg} · ${clk} · ${g.as}–${g.hs} · model ${(e.p * 100).toFixed(0)}% · proj ${e.proj?.toFixed(1)} · ${e.trig.map(x => x.t || x.k).join(', ')}` };
}
const UE_LN_SPORT = { NBA: 'NBA', NCAA: 'CBB', WNCAA: 'WCBB' };   // WCBB = the job's women's totals (snapshot.mjs step 1a)
const ueKalKey = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[.'’()-]/g, ' ').split(/\s+/).map(w => w === 'st' ? 'state' : w).filter(w => w && !['the', 'of', 'university', 'univ', 'at'].includes(w)).sort().join(' ');
const ueKalOne = (k, g, side) => [side === 'h' ? g.h : g.a, side === 'h' ? g.hf : g.af].some(n => n && ueKalKey(n) === k);
const ueKalMatch = (g, x) => { const A = ueKalKey(x.a), H = ueKalKey(x.h); return (ueKalOne(H, g, 'h') && ueKalOne(A, g, 'a')) || (ueKalOne(H, g, 'a') && ueKalOne(A, g, 'h')); };
const UE_CK = [['ht', .5], ['10', -10], ['4', -4]];
const OE_MIN = 0.52;
const OE_LG = ['NCAA', 'WNCAA'];
const OE_DEF = { dl: 0, po: 0.55, lead: 20 }, OE_DEF_STRICT = { dl: -3, po: 0.55, lead: 12 };   // strict = fewer, cleaner games (Dec 19–21: 9-2)
const oeDeflate = (lg, dl, po, lead, D = OE_DEF) => OE_LG.includes(lg) && Number.isFinite(dl) && dl <= D.dl && Number.isFinite(po) && po >= D.po && Number.isFinite(lead) && lead <= D.lead;
function oeEval(e, C) {
  if (!Number.isFinite(e.pRaw) || !Number.isFinite(e.rem)) return null;
  const m = e.margin, rem = e.rem, FD = C.foul ?? C.dead, g = e.g, homeLeads = (g.hs || 0) > (g.as || 0);
  const sdm = Math.max(1.5, C.sdK * 1.1 * Math.sqrt(Math.max(rem, 0.5)));
  const pot = rem > 0 ? Math.min(0.25, Math.exp(-0.5 * (m / sdm) ** 2) / (sdm * Math.sqrt(2 * Math.PI))) : 0;
  const po = (1 - e.pRaw) * (1 - pot) + pot * 0.95;
  const blowThr = g.lg === 'NBA' ? (e.enter4 ? C.blow4 : C.blowHT) : homeLeads ? C.blowHome : C.blowRoad;
  const sg = [];
  if (e.secondHalf && rem <= 12 && m <= FD + 3) sg.push('close');
  if (e.delta != null && e.delta <= -6 && m <= 12) sg.push('cold');
  if (pot >= 0.06) sg.push('ot');
  const blow = m >= blowThr;
  // v2 (owner, Dec 21 2026, from the Dec 19–20 shadow log: model over chance 50%+ went 62% over the live line, the signals added
  // nothing and "cold" was 41%): pick = over chance OE_MIN+ in college (men's + women's), no cold start. v1 kept as oe1 for comparison.
  const pick1 = po >= 0.55 && !blow && sg.length > 0, pick = po >= OE_MIN && OE_LG.includes(g.lg) && !sg.includes('cold');
  const pickD = oeDeflate(g.lg, e.delta, po, m);
  return { po, pot, sg, blow, pick, pick1, pickD };
}
const ueCkAt = (C, v) => v > 0 && v < 1 ? C.min * v : C.min + v;   // a UE_CK mark in minutes played
function ueCheckCp(C, el) {   // which checkpoint a game is in: [name, minutes past it], or null
  for (let i = UE_CK.length - 1; i >= 0; i--) { const t = ueCkAt(C, UE_CK[i][1]); if (el >= t && el < C.min) return [UE_CK[i][0], el - t]; }
  return null;
}
function ueCheckRow(e, C, cp, now) {
  const g = e.g, O = oeEval(e, C);
  return { id: `${g.id}|${cp}`, lg: g.lg, m: `${g.a} @ ${g.h}`, cp, at: now, el: +e.el.toFixed(1), as: g.as || 0, hs: g.hs || 0, mg: Math.abs((g.hs || 0) - (g.as || 0)),
    line: g.liveAuto.line, un: g.liveAuto.under ?? null, pre: e.pre ?? null, mt: Number.isFinite(e.proj) ? +e.proj.toFixed(1) : null, pu: Number.isFinite(e.p) ? +e.p.toFixed(3) : null, hc: g.hc ?? null, ac: g.ac ?? null, y: null,
    ...(O ? { pr: +e.pRaw.toFixed(3), po: +O.po.toFixed(3), pot: +O.pot.toFixed(3), dl: e.delta != null ? +e.delta.toFixed(1) : null, sg: O.sg.join(' '), bl: O.blow ? 1 : 0, oe: O.pick ? 1 : 0, oe1: O.pick1 ? 1 : 0, oed: O.pickD ? 1 : 0, oev: 2, ov: g.liveAuto.over ?? null, ovb: g.liveAuto.overBook ?? null } : {}) };
}
export { UE, UE_ODDS_KEY, num, clamp, signed, normCdf, invNorm, implied, fmtOdds, SHARP_SET, UE_CFG, UE_HIGH_MAJOR, ueProf, UE_RATE_SD, UE_ODDS_S, ueUpHalf, ueClock, ueParseClock, ueEval, UE_PPP, ueTempo, ueBoard, ueFixClock, ueTok, ueSim, UE_NAME_MIN, ueFindEv, ueTotals, UE_FRESH_MS, ueLogRow, ueShadowRow, ueAlertItem, UE_LN_SPORT, ueKalKey, ueKalOne, ueKalMatch, UE_CK, OE_MIN, OE_LG, OE_DEF, oeDeflate, oeEval, ueCkAt, ueCheckCp, ueCheckRow };
