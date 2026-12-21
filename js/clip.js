// ModelCitizens · 🎬 clip maker (Sim Breakdown → Export clip, admin keys only). Loaded on demand by loadMod('clip') the first
// time the button is pressed (owner, Dec 21 2026: split rarely used code out of index.html). Shares index.html's globals.
const clipStrip =h => String(h || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// timeline of the typical game: scoring plays (and NFL/NBA play text), scaled to [0,1]
// NBA box score for the clip: every counting stat (incl. 3PA, FT, turnovers) credited play by play, and minutes from
// who was on the floor (sbNbaFive) through the game, so team minutes add up to 5 × game length
function clipCredit(box, x) {
  const B = p => box[p.id] || (box[p.id] = { pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, to: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0 });
  if (x.kind === 'make') { const q = B(x.shooter); q.pts += x.pts + (x.and1 ? 1 : 0); q.fgm++; q.fga++; if (x.pts === 3) { q.tpm++; q.tpa++; } if (x.and1) { q.ftm++; q.fta++; }
    if (x.ast) B(x.ast).ast++; if (x.putback) { B(x.firstMiss).fga++; q.reb++; } return [x.shooter, x.ast, x.firstMiss]; }
  if (x.kind === 'ft') { const q = B(x.shooter); q.pts += x.pts; q.ftm += x.pts; q.fta += x.of || 2; if (x.reb && !x.reb.tm) B(x.reb.by).reb++; return [x.shooter, x.reb?.by]; }
  if (x.kind === 'miss') { const q = B(x.shooter); q.fga++; if (x.three) q.tpa++; if (x.blk) B(x.blk).blk++; if (x.oreb) { B(x.oreb).reb++; B(x.second).fga++; } if (x.reb && !x.reb.tm) B(x.reb.by).reb++; return [x.shooter, x.blk, x.oreb, x.second, x.reb?.by]; }
  if (x.kind === 'to') { B(x.lost).to++; if (x.stl) B(x.stl).stl++; return [x.lost, x.stl]; }
  return [];
}
function clipNbaBox(ev, T, sc) {
  const per = sc.per, min = {}, steps = per.n * 400, dt = per.n / steps;
  for (let i = 0; i < steps; i++) { const t = (i + 0.5) * dt; for (const sd of ['a', 'h']) for (const p of sbNbaFive(T[sd], t)) min[p.id] = (min[p.id] || 0) + dt * per.len; }
  const final = {}; for (const x of sc.plays) clipCredit(final, x);
  return { T, plays: sc.plays, text: sc.plays.map(x => clipStrip(sbNbaText(x, ev, per))), min, final };
}
// NFL box score for the clip: sbNflCredit (same as the page's box) plus longest run/catch and turnovers by team
function clipNflCredit(box, to, p) {
  sbNflCredit(box, p);
  if (p.kind === 'run') { const b = box[p.who.id]; b.lr = Math.max(b.lr || 0, p.gain); }
  if (p.kind === 'pass' && p.comp) { const b = box[p.to.id]; b.lc = Math.max(b.lc || 0, p.gain); }
  if (p.kind === 'int' || p.kind === 'fum') to[p.side] = (to[p.side] || 0) + 1;
  return p.kind === 'pass' ? [p.qb, p.to] : p.kind === 'run' || p.kind === 'fum' ? [p.who] : p.kind === 'int' ? [p.qb, p.to] : [];
}
// End-of-clip highlights (owner, Nov 2026): the top 3 performers of the game and its key moments, shown after the final
// buzzer instead of a still score card. Built once per clip from the replayed game (box score + scoring plays).
function clipHighlights(D) {
  if (D.hl !== undefined) return D.hl;
  const { ev, sc } = D, per = sc.per, A = ev.awayAbbr, Hm = ev.homeAbbr, ab = sd => sd === 'a' ? A : Hm, NB = sc.nba, NF = sc.nfl;
  if (!NB && !NF) return (D.hl = null);
  const when = t => { const q = Math.min(per.n - 1, Math.floor(t * per.n)), left = (1 - (t * per.n - q)) * per.len, m = Math.floor(left), sec = Math.floor((left - m) * 60); return `${per.lab}${q + 1} ${m}:${String(sec).padStart(2, '0')}`; };
  const perf = [];
  if (NB) {
    const B = NB.final, all = ['a', 'h'].flatMap(sd => NB.T[sd].all.map(p => ({ p, sd, b: B[p.id] }))).filter(x => x.b);
    const gs = x => x.b.pts + 1.2 * x.b.reb + 1.5 * x.b.ast + 3 * (x.b.stl + x.b.blk) + x.b.tpm;
    const line = b => [`${b.pts} PTS`, b.reb >= 3 ? `${b.reb} REB` : '', b.ast >= 3 ? `${b.ast} AST` : '', b.blk >= 2 ? `${b.blk} BLK` : '', b.stl >= 2 ? `${b.stl} STL` : '', b.tpm >= 3 ? `${b.tpm} 3PM` : ''].filter(Boolean).slice(0, 4).join(' · ');
    const top = all.sort((x, y) => gs(y) - gs(x)); let pick = top.slice(0, 3);
    if (pick.length === 3 && pick.every(x => x.sd === pick[0].sd)) { const o = top.find(x => x.sd !== pick[0].sd); if (o) pick = [pick[0], pick[1], o]; }
    for (const x of pick) perf.push({ name: x.p.name, sd: x.sd, line: line(x.b), tag: x.b.pts >= 10 && x.b.reb >= 10 && x.b.ast >= 10 ? 'TRIPLE-DOUBLE' : [x.b.pts, x.b.reb, x.b.ast, x.b.blk, x.b.stl].filter(v => v >= 10).length >= 2 ? 'DOUBLE-DOUBLE' : x.b.pts >= 30 ? `${x.b.pts}-PIECE` : '' });
  } else {
    const B = NF.final, all = ['a', 'h'].flatMap(sd => NF.T[sd].all.map(p => ({ p, sd, b: B[p.id] }))).filter(x => x.b);
    const gs = x => (x.b.py || 0) / 25 + 4 * (x.b.ptd || 0) - 2 * (x.b.int || 0) + (x.b.ry || 0) / 10 + 6 * (x.b.rtd || 0) + (x.b.cy || 0) / 10 + 6 * (x.b.ctd || 0) + 0.5 * (x.b.rec || 0);
    const line = b => b.a ? `${b.c}/${b.a} · ${b.py} YDS${b.ptd ? ` · ${b.ptd} TD` : ''}${b.int ? ` · ${b.int} INT` : ''}` + (b.ry >= 20 ? ` · ${b.ry} RUSH` : '')
      : (b.ry || 0) >= (b.cy || 0) ? `${b.car} CAR · ${b.ry} YDS${b.rtd ? ` · ${b.rtd} TD` : ''}${b.rec ? ` · ${b.rec} REC` : ''}` : `${b.rec} REC · ${b.cy} YDS${b.ctd ? ` · ${b.ctd} TD` : ''}`;
    const top = all.sort((x, y) => gs(y) - gs(x)); let pick = top.slice(0, 3);
    if (pick.length === 3 && pick.every(x => x.sd === pick[0].sd)) { const o = top.find(x => x.sd !== pick[0].sd); if (o) pick = [pick[0], pick[1], o]; }
    for (const x of pick) { const td = (x.b.ptd || 0) + (x.b.rtd || 0) + (x.b.ctd || 0); perf.push({ name: x.p.name, sd: x.sd, line: line(x.b), tag: td >= 3 ? `${td} TOUCHDOWNS` : (x.b.py || 0) >= 300 ? '300-YARD DAY' : (x.b.ry || 0) >= 100 || (x.b.cy || 0) >= 100 ? '100-YARD DAY' : '' }); }
  }
  // key moments from the scoring plays: biggest lead, best run, the score that put the winner ahead for good
  const its = sc.items.filter(it => it.pts > 0).slice().sort((x, y) => x.t - y.t), mom = [];
  let a = 0, h = 0, big = { m: 0 }, run = { sd: null, pts: 0, t0: 0 }, best = { pts: 0 }, goAhead = null;
  const win = sc.A > sc.H ? 'a' : sc.H > sc.A ? 'h' : null;
  for (const it of its) {
    const before = h - a; if (it.side === 'a') a += it.pts; else h += it.pts; const m = h - a;
    if (Math.abs(m) > Math.abs(big.m)) big = { m, t: it.t };
    if (run.sd === it.side) run.pts += it.pts; else run = { sd: it.side, pts: it.pts, t0: it.t };
    if (run.pts > best.pts) best = { ...run, t1: it.t };
    if (win && ((win === 'h' && before <= 0 && m > 0) || (win === 'a' && before >= 0 && m < 0))) goAhead = { it, a, h };
  }
  if (goAhead && goAhead.it !== its.find(x => x.side === win)) mom.push({ sd: win, big: 'AHEAD FOR GOOD', text: goAhead.it.text || `${ab(win)} score`, when: when(goAhead.it.t) });
  else if (win) mom.push({ sd: win, big: 'WIRE TO WIRE', text: `${ab(win)} never trailed`, when: 'all game' });
  if (big.m) mom.push({ sd: big.m > 0 ? 'h' : 'a', big: `LED BY ${Math.abs(big.m)}`, text: `${ab(big.m > 0 ? 'h' : 'a')}'s biggest lead of the game`, when: when(big.t) });
  if (NB && best.pts >= 8) mom.push({ sd: best.sd, big: `${best.pts}–0 RUN`, text: `${ab(best.sd)} ripped off ${best.pts} straight`, when: when(best.t0) });
  if (NF) { const tds = NF.plays.filter(p => p.td).sort((x, y) => (y.gain || 0) - (x.gain || 0)); const L = tds[0];
    if (L && L.gain >= 15) mom.push({ sd: L.side, big: `${L.gain}-YARD TD`, text: clipStrip(sbNflText(L, ev)), when: when(L.t / per.n) });
    const to = NF.to || {}; const tk = (to.a || 0) + (to.h || 0); if (tk >= 2) { const sd = (to.a || 0) > (to.h || 0) ? 'h' : 'a'; mom.push({ sd, big: `${Math.max(to.a || 0, to.h || 0)} TAKEAWAYS`, text: `${ab(sd)}'s defense forced ${Math.max(to.a || 0, to.h || 0)} turnovers`, when: 'game' }); } }
  return (D.hl = { perf, mom: mom.slice(0, 3) });
}
function clipNflBox(ev, T, sc) {
  const final = {}, to = {}; for (const p of sc.plays) if (p.kind !== 'toss') clipNflCredit(final, to, p);
  return { T, plays: sc.plays, text: sc.plays.map(p => clipStrip(sbNflText(p, ev))), final, to };
}
function clipScript(ev, s, idx, tgt = null) {
  const A = tgt?.A ?? s.simA[idx], H = tgt?.H ?? s.simH[idx], seed = (hashStr(ev.eventId) + idx * 7919) >>> 0, out = { A, H, items: [], per: SB_PERIODS(ev.sport), line: null };
  const ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr;
  try {
    if (ev.sport === 'NFL' || ev.sport === 'CFB') { const T = sbNflTeams(ev, s); if (T) {
      let fix = null;   // the game on screen gives each player's line; the clip replays those lines to the blended score
      if (tgt && (A !== s.simA[idx] || H !== s.simH[idx])) { const base = sbNflScript(ev, s.simA[idx], s.simH[idx], seed, T), box = {};
        for (const p of base.plays) if (p.kind !== 'toss') sbNflCredit(box, p); fix = new Map(Object.entries(box)); }
      const sc = sbNflScript(ev, A, H, seed, T, fix); out.per = sc.per; out.line = sc.line;
      out.nfl = clipNflBox(ev, T, sc); try { out.hype = clipHypeNfl(ev, sc); } catch {}
      const sideOf = p => p.kind === 'safetypts' ? p.side : p.side;
      for (const p of sc.plays) { const big = p.td || p.kind === 'fg' || p.kind === 'int' || p.kind === 'fum' || p.kind === 'downs' || p.kind === 'safetypts' || ((p.kind === 'pass' || p.kind === 'run') && p.gain >= 20);
        if (!big && !p.pts) continue;
        out.items.push({ t: p.t / sc.per.n, side: sideOf(p), pts: p.pts || 0, text: clipStrip(sbNflText(p, ev)), banner: p.td ? 'TOUCHDOWN' : p.kind === 'fg' ? 'FIELD GOAL' : p.kind === 'int' ? 'INTERCEPTED' : p.kind === 'fum' ? 'FUMBLE' : p.kind === 'downs' ? 'STOPPED' : p.kind === 'safetypts' ? 'SAFETY' : null,
          turn: p.kind === 'int' || p.kind === 'fum' || p.kind === 'downs' }); } } }
    else if (ev.sport === 'NBA' || ev.sport === 'CBB') { const T = sbNbaTeams(ev, s); if (T) {
      // the game on screen (its own score) gives each player's line; the clip replays those lines to the blended score
      let fix = null;
      if (tgt && (A !== s.simA[idx] || H !== s.simH[idx])) { const base = sbNbaScript(ev, s, s.simA[idx], s.simH[idx], seed, T), box = {};
        for (const x of base.plays) if (x.kind !== 'tip') sbNbaCredit(box, x); fix = new Map(Object.entries(box)); }
      const sc = sbNbaScript(ev, s, A, H, seed, T, fix); out.per = sc.per; out.line = sc.line;
      for (const x of sc.plays) { if (x.kind !== 'make' && x.kind !== 'ft') continue; out.items.push({ t: x.t / sc.per.n, side: x.side, pts: x.pts + (x.and1 ? 1 : 0), text: clipStrip(sbNbaText(x, ev, sc.per)), banner: null }); }
      out.nba = clipNbaBox(ev, T, sc); try { out.hype = clipHypeNba(ev, sc); } catch {} } }
  } catch {}
  { let a = 0, h = 0; for (const it of out.items) { if (it.side === 'a') a += it.pts; else h += it.pts; } if (a !== A || h !== H) { out.items = []; out.nba = null; out.nfl = null; out.hype = null; } }   // the clip must land exactly on the sim's final score
  if (!out.items.length) {
    const sc = sbGameScript(ev, A, H, seed); out.per = sc.per; out.line = sc.line;
    const word = ev.sport === 'NHL' || isSoc(ev.sport) ? 'GOAL' : ev.sport === 'MLB' ? (v => v > 1 ? `${v} RUNS SCORE` : 'RUN SCORES') : 'SCORE';
    for (const p of sc.plays) out.items.push({ t: p.t / sc.per.n, side: p.side, pts: p.v, text: `${ab(p.side)} ${typeof word === 'function' ? word(p.v).toLowerCase() : word.toLowerCase()}`, banner: ev.sport === 'NHL' || isSoc(ev.sport) ? 'GOAL' : null });
  }
  return out;
}
// 🔥 Hype moments (owner, Nov 2026): the biggest plays of the clip get a big slam-in callout ("BRUNSON, BANG!",
// "TO THE HOUSE!") with a flash, a shake and a short slow-motion around them. Picked from the game script itself, so they
// always match the score on screen: clutch threes, late go-ahead buckets, buzzer-beaters, runs, 30/40-point nights;
// NFL touchdowns (long ones louder), late go-ahead scores, takeaways and big gains. At most CLIP_HYPE_MAX per clip.
const CLIP_HYPE_MAX = 10, CLIP_HYPE_LEN = 1.6;   // seconds on screen (video time); 10 since the game segment got longer for X (Nov 2026)
const clipLast = p => String(p?.name || p?.short || '').replace(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim().split(/\s+/).pop().toUpperCase() || '';
function clipHypePick(c) {
  const out = []; c.sort((x, y) => y.pr - x.pr || y.t - x.t);
  // fillers (priority ≤ 4: and-ones, putbacks, splashes, big gains) at most once each and 3 in all, so the big moments stand out
  let fill = 0; const kinds = new Set(), perBig = {};
  for (const x of c) { if (out.length >= CLIP_HYPE_MAX) break; if (out.some(o => Math.abs(o.t - x.t) < 0.05)) continue;
    if (x.pr <= 4) { if (fill >= 4 || kinds.has(x.big)) continue; fill++; kinds.add(x.big); }
    if (x.star) { const k = x.star + '|' + x.kind2; if (perBig[k]) continue; perBig[k] = 1; }   // the same player's same kind of moment only once
    out.push(x); }
  return out.sort((x, y) => x.t - y.t);
}
function clipHypeNba(ev, sc) {
  const per = sc.per, reg = SB_PERIODS(ev.sport).n, len = per.len || 12, ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr, c = [];
  let a = 0, h = 0, run = { sd: null, pts: 0, from: 0, shown: false }; const pts = {}, threes = {}, final = sc.plays.filter(x => x.kind === 'make' || x.kind === 'ft').pop();
  for (const x of sc.plays) {
    if (x.kind !== 'make' && x.kind !== 'ft') continue;
    const v = x.pts + (x.and1 ? 1 : 0); if (!v) continue;
    const me = x.side === 'a' ? a : h, op = x.side === 'a' ? h : a, m = me - op;
    const left = x.t < reg ? (reg - x.t) * len : (Math.floor(x.t) + 1 - x.t) * 5, f = x.t / per.n, nm = clipLast(x.shooter), sd = x.side;
    if (x.side === 'a') a += v; else h += v;
    if (run.sd === sd) run.pts += v; else run = { sd, pts: v, from: op, shown: false };
    if (x.kind === 'make') {
      const p0 = pts[x.shooter.id] || 0, p1 = p0 + v; pts[x.shooter.id] = p1 + 0;
      const inPer = x.t - Math.floor(x.t), last = x === final && x.t >= reg - 0.01;
      if (last && m <= 0 && m + v > 0) c.push({ t: f, sd, pr: 11, sub: nm, big: 'GAME WINNER!' });
      else if (inPer > 0.992 || (x.t >= reg && x.t - Math.floor(x.t) > 0.99)) c.push({ t: f, sd, pr: 7, sub: nm, big: 'AT THE BUZZER!' });
      else if (x.pts === 3 && left <= 4 && Math.abs(m) <= 6) c.push({ t: f, sd, pr: 9 + (m <= 0 && m + v > 0 ? 1 : 0), sub: `${nm},`, big: 'BANG!' });
      else if (left <= 2.5 && m <= 0 && m + v > 0) c.push({ t: f, sd, pr: 9, sub: `${nm} PUTS ${ab(sd)} UP`, big: 'CLUTCH!' });
      else if (left <= 2.5 && m < 0 && m + v === 0) c.push({ t: f, sd, pr: 7, sub: nm, big: 'TIED UP!' });
      else if (left <= 2.5 && m >= 1 && m <= 5 && m + v >= 4) c.push({ t: f, sd, pr: 7, sub: nm, big: 'DAGGER!' });
      else if (x.and1) c.push({ t: f, sd, pr: 4, sub: nm, big: 'AND ONE!' });
      else if (x.putback) c.push({ t: f, sd, pr: 3, sub: nm, big: 'PUTBACK SLAM!' });
      else if (x.pts === 3) c.push({ t: f, sd, pr: 2, sub: `${nm},`, big: 'SPLASH!' });
      if (x.pts === 3) { const k = `${x.shooter.id}|${Math.floor(x.t)}`; threes[k] = (threes[k] || 0) + 1; if (threes[k] === 3) c.push({ t: f + 0.0001, sd, pr: 5, sub: `${nm} IS HEATING UP`, big: 'ON FIRE!' }); }
      for (const ms of [40, 30]) if (p0 < ms && p1 >= ms) { c.push({ t: f + 0.0001, sd, pr: ms === 40 ? 8 : 6, sub: nm, big: `${ms} PIECE!` }); break; }
    }
    if (!run.shown && run.pts >= 8 && op === run.from) { run.shown = true; c.push({ t: f + 0.0002, sd, pr: 5, sub: `${ab(sd)} ON A`, big: `${run.pts}-0 RUN!` }); }
  }
  clipHypeNbaStars(ev, sc, c, reg, per);
  return clipHypePick(c);
}
// 🔥 player storylines (owner, Nov 2026: "if one player is on fire or on pace for a big game, highlight it"): every player's
// running line through the sample game → quarter explosions, hot streaks, perfect from deep, on-pace calls at the half and
// after the 3rd, double-/triple-doubles and the triple-double watch
function clipHypeNbaStars(ev, sc, c, reg, per) {
  const S = new Map(), st = q => S.get(q.id) || (S.set(q.id, { q, pts: 0, reb: 0, ast: 0, tpm: 0, tpa: 0, streak: 0, qp: {}, dd: false, td: false }), S.get(q.id));
  const ord = n => n >= reg ? 'OT' : ['1ST', '2ND', '3RD', '4TH'][n] || `${n + 1}TH`, half = reg / 2, perName = reg === 2 ? 'HALF' : 'QUARTER';
  const marks = [{ at: half, label: 'AT THE HALF', done: false, min: 28 }, ...(reg === 4 ? [{ at: 3, label: 'AFTER THREE', done: false, min: 34 }] : [])];
  const push = (x, sd, pr, sub, big, q, kind2) => c.push({ t: x.t / per.n + 0.0003, sd, pr, sub, big, star: q.id, kind2 });
  const dbl = o => [o.pts, o.reb, o.ast].filter(v => v >= 10).length;
  for (const x of sc.plays) {
    // the half / end of the 3rd: who is on pace for a big night (and triple-double watch)
    for (const mk of marks) if (!mk.done && x.t >= mk.at) { mk.done = true;
      const top = [...S.values()].sort((a, b) => b.pts - a.pts)[0];
      if (top && top.pts > 0) { const pace = top.pts * reg / mk.at, r5 = Math.round(pace / 5) * 5;
        if (pace >= mk.min) push(x, top.q.side || (sc.plays.find(y => y.shooter === top.q)?.side), pace >= 40 ? 7 : 6, `${clipLast(top.q)} · ${top.pts} PTS ${mk.label}`, `ON PACE FOR ${r5}!`, top.q, 'pace' + mk.at); }
      if (reg === 4 && mk.at === 3) for (const o of S.values()) if (!o.td && [o.pts, o.reb, o.ast].every(v => v >= 7)) {
        push(x, sc.plays.find(y => y.shooter === o.q || y.ast === o.q)?.side, 6, `${clipLast(o.q)} · ${o.pts}-${o.reb}-${o.ast} AFTER THREE`, 'TRIPLE-DOUBLE WATCH', o.q, 'tdw'); break; } }
    const sd = x.side, qn = Math.floor(x.t);
    if ((x.kind === 'make' || x.kind === 'ft') && x.shooter) { const o = st(x.shooter), v = x.pts + (x.and1 ? 1 : 0); o.q.side = sd; o.pts += v; o.qp[qn] = (o.qp[qn] || 0) + v;
      if (x.kind === 'make') { o.streak++; if (x.pts === 3) { o.tpm++; o.tpa++; } }
      if (x.kind === 'make' && o.streak === 5) push(x, sd, 5, `${clipLast(o.q)} · 5 STRAIGHT BUCKETS`, 'HOT HAND!', o.q, 'streak');
      if (x.pts === 3 && o.tpm === 4 && o.tpa === 4) push(x, sd, 6, `${clipLast(o.q)} · 4 FOR 4 FROM DEEP`, 'CAN\'T MISS!', o.q, 'perfect3');
      const qp = o.qp[qn]; if (qp - v < 12 && qp >= 12) push(x, sd, qp >= 15 ? 8 : 7, `${clipLast(o.q)} · ${qp} IN THE ${ord(qn)}${reg === 2 ? ' HALF' : ''}`, 'ON FIRE!', o.q, 'qfire' + qn); }
    if (x.kind === 'miss' && x.shooter) { const o = st(x.shooter); o.streak = 0; if (x.three) o.tpa++; }
    if (x.ast && x.kind === 'make') { const o = st(x.ast); o.q.side = sd; o.ast++; }
    const rb = x.reb && !x.reb.tm ? x.reb.by : null; if (rb) { const o = st(rb); o.q.side = x.reb.side; o.reb++; }
    if (x.oreb) { const o = st(x.oreb); o.q.side = sd; o.reb++; }
    for (const o of [x.shooter, x.ast, rb, x.oreb].filter(Boolean).map(q => S.get(q.id))) {
      if (!o) continue; const k = dbl(o);
      if (k >= 3 && !o.td) { o.td = true; push(x, o.q.side, 9, `${clipLast(o.q)} · ${o.pts}-${o.reb}-${o.ast}`, 'TRIPLE-DOUBLE!', o.q, 'td'); }
      else if (k >= 2 && !o.dd) { o.dd = true; push(x, o.q.side, 4, `${clipLast(o.q)} · ${o.pts}-${o.reb}-${o.ast}`, 'DOUBLE-DOUBLE', o.q, 'dd'); } }
  }
}
function clipHypeNfl(ev, sc) {
  const per = sc.per, reg = SB_PERIODS(ev.sport).n, len = per.len || 15, ab = sd => sd === 'a' ? ev.awayAbbr : ev.homeAbbr, c = [];
  let a = 0, h = 0; const scoring = sc.plays.filter(p => p.pts), lastScore = scoring[scoring.length - 1];
  for (const p of sc.plays) {
    if (p.kind === 'toss') continue;
    const sd = p.side, me = sd === 'a' ? a : h, op = sd === 'a' ? h : a, m = me - op, left = p.t < reg ? (reg - p.t) * len : 5, f = p.t / per.n, late = left <= 5;
    if (p.pts) { if (sd === 'a') a += p.pts; else h += p.pts; }
    const takesLead = p.pts && m <= 0 && m + p.pts > 0, other = ab(sd === 'a' ? 'h' : 'a');
    if (p.td) {
      const who = clipLast(p.kind === 'pass' ? p.to : p.who);
      if (late && takesLead) c.push({ t: f, sd, pr: 10, sub: `${who} PUTS ${ab(sd)} AHEAD`, big: 'GO-AHEAD TD!' });
      else if (p.gain >= 40) c.push({ t: f, sd, pr: 8, sub: `${who} · ${p.gain} YARDS`, big: 'TO THE HOUSE!' });
      else c.push({ t: f, sd, pr: 5, sub: p.kind === 'pass' ? `${clipLast(p.qb)} → ${who}` : `${who} PUNCHES IT IN`, big: 'TOUCHDOWN!' });
    } else if (p.kind === 'fg' && late && (takesLead || m + p.pts === 0)) c.push({ t: f, sd, pr: p === lastScore && takesLead && left < 1 ? 11 : 9, sub: takesLead ? `${ab(sd)} TAKES THE LEAD` : `${ab(sd)} TIES IT`, big: "IT'S GOOD!" });
    else if (p.kind === 'int') c.push({ t: f, sd, pr: late ? 8 : 6, sd: sd === 'a' ? 'h' : 'a', sub: `${other} D COMES UP BIG`, big: 'PICKED OFF!' });
    else if (p.kind === 'fum') c.push({ t: f, sd, pr: late ? 8 : 6, sd: sd === 'a' ? 'h' : 'a', sub: `${clipLast(p.who)} COUGHS IT UP`, big: 'FUMBLE!' });
    else if (p.kind === 'downs' && late) c.push({ t: f, sd, pr: 7, sd: sd === 'a' ? 'h' : 'a', sub: `${other} HOLDS`, big: 'STONEWALLED!' });
    else if (p.kind === 'safetypts') c.push({ t: f, sd, pr: 7, sub: `${ab(sd)} D`, big: 'SAFETY!' });
    else if ((p.kind === 'pass' || p.kind === 'run') && p.gain >= 30) c.push({ t: f, sd, pr: 4, sub: `${clipLast(p.kind === 'pass' ? p.to : p.who)} +${p.gain}`, big: 'BIG PLAY!' });
  }
  clipHypeNflStars(ev, sc, c, reg, per);
  return clipHypePick(c);
}
// 🔥 NFL storylines: 100-yard rushing / receiving days, 300-yard passers, a player's 2nd / 3rd TD, and who is on pace at the half
function clipHypeNflStars(ev, sc, c, reg, per) {
  const S = new Map(), st = (q, side) => { if (!q) return null; const k = q.id || q.name; if (!S.has(k)) S.set(k, { q, side, ry: 0, rc: 0, py: 0, td: 0, hit: {} }); return S.get(k); };
  const push = (p, side, pr, sub, big, o, kind2) => c.push({ t: p.t / per.n + 0.0003, sd: side, pr, sub, big, star: o.q.id || o.q.name, kind2 });
  let halfDone = false;
  for (const p of sc.plays) {
    if (!halfDone && p.t >= reg / 2) { halfDone = true;
      const all = [...S.values()].map(o => ({ o, k: o.ry >= o.rc ? 'ry' : 'rc', v: Math.max(o.ry, o.rc) })).sort((a, b) => b.v - a.v), top = all[0];
      const qb = [...S.values()].sort((a, b) => b.py - a.py)[0];
      if (top && top.v >= 60) push(p, top.o.side, 6, `${clipLast(top.o.q)} · ${top.v} ${top.k === 'ry' ? 'RUSH' : 'REC'} YDS AT THE HALF`, `ON PACE FOR ${Math.round(top.v * 2 / 10) * 10}!`, top.o, 'pace');
      else if (qb && qb.py >= 170) push(p, qb.side, 6, `${clipLast(qb.q)} · ${qb.py} PASS YDS AT THE HALF`, `ON PACE FOR ${Math.round(qb.py * 2 / 10) * 10}!`, qb, 'pace'); }
    if (!(p.kind === 'pass' || p.kind === 'run') || !(p.gain > -50)) continue;
    const sd = p.side;
    if (p.kind === 'run') { const o = st(p.who, sd); if (!o) continue; const b = o.ry; o.ry += p.gain;
      if (b < 100 && o.ry >= 100) push(p, sd, 6, `${clipLast(o.q)} · ${o.ry} RUSHING YDS`, 'CENTURY MARK!', o, 'r100');
      if (p.td) { o.td++; if (o.td === 2) push(p, sd, 6, `${clipLast(o.q)} SCORES AGAIN`, 'TWO TOUCHDOWNS!', o, 'td2'); if (o.td === 3) push(p, sd, 8, `${clipLast(o.q)} · 3 TDS`, 'HAT TRICK!', o, 'td3'); } }
    else { const r = st(p.to, sd), q = st(p.qb, sd);
      if (r && p.comp !== false && p.gain != null) { const b = r.rc; r.rc += p.gain;
        if (b < 100 && r.rc >= 100) push(p, sd, 6, `${clipLast(r.q)} · ${r.rc} RECEIVING YDS`, 'CENTURY MARK!', r, 'c100');
        if (p.td) { r.td++; if (r.td === 2) push(p, sd, 6, `${clipLast(r.q)} SCORES AGAIN`, 'TWO TOUCHDOWNS!', r, 'td2'); if (r.td === 3) push(p, sd, 8, `${clipLast(r.q)} · 3 TDS`, 'HAT TRICK!', r, 'td3'); } }
      if (q && p.comp !== false && p.gain != null) { const b = q.py; q.py += p.gain; if (b < 300 && q.py >= 300) push(p, sd, 7, `${clipLast(q.q)} · ${q.py} PASSING YDS`, '300 CLUB!', q, 'p300'); } }
  }
}
// slow motion around the hype moments: game time runs ~3× slower for a few seconds of game clock around each one
// (the clip keeps its length; the quiet stretches go a little faster)
function clipWarp(hype) {
  if (!hype?.length) return null;
  const N = 1500, C = new Float64Array(N + 1); let acc = 0;
  for (let i = 1; i <= N; i++) { const x = i / N; let w = 1; for (const hp of hype) { const d = (x - hp.t + 0.004) / 0.009; w += 2.2 * Math.exp(-d * d); } acc += w / N; C[i] = acc; }
  for (let i = 0; i <= N; i++) C[i] /= acc;
  return C;
}
const clipWarpInv = (C, u) => { if (!C) return u; let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (C[mid] < u) lo = mid; else hi = mid; }
  const span = C[hi] - C[lo] || 1; return (lo + (u - C[lo]) / span) / (C.length - 1); };
const clipWarpFwd = (C, x) => { if (!C) return x; const N = C.length - 1, i = Math.min(N - 1, Math.max(0, Math.floor(x * N))), r = x * N - i; return C[i] + (C[i + 1] - C[i]) * r; };
// drawn on top of every game layout
function clipHypeDraw(X, D, t, CW = CLIP_W, CH = CLIP_H, CY = 860) {
  const hy = D.sc.hype; if (!hy?.length) return;
  const TT = D.times || CLIP_T, T2 = TT.hook + TT.model + TT.dist, T3 = T2 + TT.game; if (t < T2 || t >= T3) return;
  let it = null, age = 0;
  for (const hp of hy) { const vs = T2 + clipWarpFwd(D.warp, hp.t) / 1.03 * TT.game; if (t >= vs && t < vs + CLIP_HYPE_LEN) { it = hp; age = t - vs; } }
  if (!it) return;
  const W = CW, F = CLIP_FONT, col = it.sd === 'a' ? D.colA : D.colH, cy = CY, big = it.pr >= 8;
  const lerp = (p, q, u) => p + (q - p) * Math.max(0, Math.min(1, u));
  const sc = age < 0.14 ? lerp(2.4, 0.92, age / 0.14) : age < 0.26 ? lerp(0.92, 1, (age - 0.14) / 0.12) : 1 + 0.035 * (age - 0.26);
  const fade = age > CLIP_HYPE_LEN - 0.3 ? Math.max(0, (CLIP_HYPE_LEN - age) / 0.3) : 1, shake = age < 0.4 ? (1 - age / 0.4) * (big ? 20 : 12) : 0;
  X.save();
  // flash
  if (age < 0.22) { X.globalAlpha = (1 - age / 0.22) * (big ? 0.55 : 0.35); X.fillStyle = '#fff'; X.fillRect(0, 0, W, CH); }
  X.globalAlpha = fade; X.translate(W / 2 + Math.sin(age * 95) * shake, cy + Math.cos(age * 77) * shake * 0.6);
  // light rays for the biggest moments
  if (big) { X.save(); X.rotate(age * 0.6); for (let i = 0; i < 16; i++) { X.rotate(Math.PI / 8); X.beginPath(); X.moveTo(0, 0); X.lineTo(900, -55); X.lineTo(900, 55); X.closePath();
    X.fillStyle = i % 2 ? col + '30' : 'rgba(255,255,255,.07)'; X.fill(); } X.restore(); }
  X.scale(sc, sc); X.rotate(-0.07);
  // slanted band in the team color
  X.beginPath(); X.moveTo(-620, -120); X.lineTo(620, -150); X.lineTo(620, 130); X.lineTo(-620, 160); X.closePath();
  const gb = X.createLinearGradient(-600, 0, 600, 0); gb.addColorStop(0, col + '00'); gb.addColorStop(0.18, col + 'ee'); gb.addColorStop(0.82, col + 'ee'); gb.addColorStop(1, col + '00'); X.fillStyle = gb; X.fill();
  const fit = (s, size, max) => { let z = size; X.font = `italic 900 ${z}px ${F}`; while (z > 30 && X.measureText(s).width > max) { z -= 4; X.font = `italic 900 ${z}px ${F}`; } return z; };
  X.textAlign = 'center'; X.lineJoin = 'round';
  if (it.sub) { fit(it.sub, 64, 900); X.lineWidth = 10; X.strokeStyle = 'rgba(2,6,23,.85)'; X.strokeText(it.sub, 0, -50); X.fillStyle = '#fff'; X.fillText(it.sub, 0, -50); }
  const z = fit(it.big, big ? 168 : 140, 980); X.shadowColor = col; X.shadowBlur = 40; X.lineWidth = 16; X.strokeStyle = '#020617'; X.strokeText(it.big, 0, 40 + z * 0.32);
  X.shadowBlur = 0; const gt = X.createLinearGradient(0, 40 - z * 0.4, 0, 40 + z * 0.4); gt.addColorStop(0, '#fff'); gt.addColorStop(1, big ? '#fde68a' : '#e2e8f0'); X.fillStyle = gt; X.fillText(it.big, 0, 40 + z * 0.32);
  X.restore(); X.textAlign = 'left';
}
function clipData(ev, s) {
  // the game on screen (typical, or the one you rolled) blended with the 20k-sim average → the exported game
  const idx = sbTypSport(ev.sport) ? sbPickIdx(ev, s) : clipTypical(s), blend = sbTypSport(ev.sport) ? clipBlend(ev, s, idx) : null;
  const sc = clipScript(ev, s, idx, blend), V = sbVegas(ev);
  const label = 'THE MOST TYPICAL GAME';   // the video looks the same either way; the blend only moves the score
  const PAL = teamPal(ev), colA = PAL.a.c, colH = PAL.h.c;
  const mar = s.mar || Int16Array.from({ length: s.n }, (_, i) => s.simH[i] - s.simA[i]);
  // what the model says about players: NFL first TD (all sims), NBA top projected scorers, else none
  let stars = [];
  try {
    if (ev.sport === 'NFL' || ev.sport === 'CFB') { const T = sbNflTeams(ev, s), R = T ? sbNflFirstTdAll(ev, s, T) : null; if (R) stars = { title: 'FIRST TOUCHDOWN SCORER', rows: R.rows.slice(0, 3).map(x => [x.p.name, x.side === 'a' ? ev.awayAbbr : ev.homeAbbr, pct(x.n / R.n, 1)]) }; }
    else if (ev.sport === 'NBA' || ev.sport === 'CBB') { const r = (s.players || []).filter(x => x.market === 'nba_pts' && x.status !== 'out').sort((a, b) => b.mean - a.mean).slice(0, 3); if (r.length) stars = { title: 'TOP PROJECTED SCORERS', rows: r.map(x => [x.name, x.team, `${x.mean.toFixed(1)} pts`]) }; }
  } catch {}
  const times = { ...CLIP_T, ...(sc.nba || sc.nfl ? { game: 34, final: 5, box: 8 } : { box: 0 }) };   // NBA/NFL: longer game (live box / field) + a box-score page
  // intro: team names as big wordmarks (city + nickname), venue, and for outdoor football the kickoff weather with an animated layer (rain / snow / wind / thunder / cold)
  const pg = REG.pregame[`${ev.sport}:${ev.eventId}`], WE = weatherEffect(ev), w = WE?.w || null, indoor = !!(pg?.indoor || ev.indoor);
  const wind = w ? Math.max(w.gust || 0, w.wind || 0) : 0, cond = String(w?.cond || '');
  const wx = !['NFL', 'CFB'].includes(ev.sport) ? null : indoor ? { indoor: true, text: 'Indoors' } : !w ? null : {
    temp: w.temp, wind, rain: WE.wet && !WE.snow, snow: WE.snow, thunder: /thunder|storm|lightning/i.test(cond) || (w.condId >= 95),
    windy: wind >= 13, cold: w.temp != null && w.temp <= 32, inPlay: WE.pass < 0.99,
    text: [w.temp != null ? `${Math.round(w.temp)}°F` : '', cond, wind ? `wind ${Math.round(wind)} mph` : '', w.precip != null ? `${Math.round(w.precip)}% precip` : ''].filter(Boolean).join(' · ') };
  return { ev, s, idx, sc, V, colA, colH, mar, stars, times, blend, label, warp: clipWarp(sc.hype), colA2: PAL.a.c2, colH2: PAL.h.c2, venue: ev.venue || '', wx };
}
// 🌧️ animated weather for the clip intro (outdoor football): rain streaks, snow, wind gusts, lightning, frost. Deterministic
// per frame (hash of the particle index), so the recording is smooth and the same every time.
function clipWeather(X, D, t, W, H) {
  const w = D.wx; if (!w || w.indoor) return;
  const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  X.save();
  if (w.cold && !w.snow) { const g = X.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75); g.addColorStop(0, 'rgba(186,230,253,0)'); g.addColorStop(1, 'rgba(186,230,253,.18)'); X.fillStyle = g; X.fillRect(0, 0, W, H); }
  if (w.thunder) {   // flashes at fixed moments + a bolt
    for (const f of [0.55, 2.1, 3.7]) { const d = t - f; if (d >= 0 && d < 0.32) { const a = d < 0.08 ? 0.55 : d < 0.14 ? 0.12 : d < 0.2 ? 0.4 : 0.4 * (1 - (d - 0.2) / 0.12);
      X.fillStyle = `rgba(226,232,255,${a})`; X.fillRect(0, 0, W, H);
      if (d < 0.2) { const x0 = 180 + rnd(f * 9) * (W - 360); X.strokeStyle = 'rgba(255,255,255,.95)'; X.lineWidth = 7; X.shadowColor = '#c7d2fe'; X.shadowBlur = 30; X.beginPath(); X.moveTo(x0, 0);
        let x = x0, y = 0; for (let k = 1; k <= 9; k++) { x += (rnd(f * 31 + k) - 0.5) * 140; y += 95; X.lineTo(x, y); } X.stroke(); X.shadowBlur = 0; } } } }
  if (w.rain || w.thunder) { const n = w.thunder ? 170 : 120, sl = (w.windy ? 0.35 : 0.12); X.strokeStyle = 'rgba(174,214,255,.55)'; X.lineWidth = 3; X.beginPath();
    for (let i = 0; i < n; i++) { const sp = 1500 + rnd(i) * 900, y = (rnd(i + 7) * H + t * sp) % (H + 80) - 40, x = (rnd(i + 3) * W + y * sl) % W, len = 38 + rnd(i + 5) * 34;
      X.moveTo(x, y); X.lineTo(x + len * sl, y + len); } X.stroke(); }
  if (w.snow) { X.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 110; i++) { const sp = 110 + rnd(i) * 160, y = (rnd(i + 7) * H + t * sp) % (H + 20) - 10, x = (rnd(i + 3) * W + Math.sin(t * 1.6 + i) * 28 + (w.windy ? t * 160 : 0)) % W, r = 3 + rnd(i + 9) * 6;
      X.beginPath(); X.arc(x, y, r, 0, Math.PI * 2); X.fill(); } }
  if (w.windy) { X.strokeStyle = 'rgba(226,232,240,.35)'; X.lineWidth = 4; X.lineCap = 'round';
    for (let i = 0; i < 14; i++) { const y = 140 + rnd(i + 21) * (H - 280), sp = 900 + rnd(i + 2) * 700, len = 160 + rnd(i + 4) * 220, x = (rnd(i) * (W + len) + t * sp) % (W + len) - len;
      X.beginPath(); X.moveTo(x, y); X.bezierCurveTo(x + len * 0.35, y - 18, x + len * 0.65, y + 18, x + len, y); X.stroke(); } }
  X.restore();
}
// ---- 🎣 Alternative video openings (owner, Nov 2026: TikTok asked for a more visually dynamic hook to stop the scroll).
// Picked in the video panel (`STORE.clipHook`): classic (team wordmarks + venue + counter) · slam · clash · slot.
// All three put motion on screen in the first 0.3 s and land the model's answer inside the first 2 s.
const CLIP_HOOK_NAMES = { classic: '🎬 Classic', slam: '💥 Score slam', clash: '⚔️ Versus clash', slot: '🎰 Slot machine + names (default)' };
// Anton nickname wordmark: team color, black outline, 3-D shadow in the 2nd color, forward lean
function clipWord(X, N, x, y, size, maxW, col, col2, lean = 0.12) {
  let sz = size; X.font = `400 ${sz}px ${CLIP_DISPLAY}`; while (sz > 50 && X.measureText(N).width > maxW) { sz -= 6; X.font = `400 ${sz}px ${CLIP_DISPLAY}`; }
  X.save(); X.textAlign = 'center'; X.transform(1, 0, -lean, 1, y * lean, 0);
  X.fillStyle = col2; X.fillText(N, x + sz * 0.05, y + sz * 0.05); X.lineJoin = 'round'; X.lineWidth = Math.max(6, sz * 0.055); X.strokeStyle = '#05070d'; X.strokeText(N, x, y);
  X.fillStyle = col; X.fillText(N, x, y); X.restore(); return sz;
}
// the single most common final score in the sims (and how often it happened)
function clipModeScore(D) {
  if (D._mode) return D._mode; const s = D.s, m = new Map(); let best = null, bn = 0;
  for (let i = 0; i < s.n; i++) { const k = s.simA[i] * 1000 + s.simH[i], c = (m.get(k) || 0) + 1; m.set(k, c); if (c > bn) { bn = c; best = k; } }
  return (D._mode = { a: Math.floor(best / 1000), h: best % 1000, p: bn / s.n });
}
const easeBack = u => { const c = 1.9; u = Math.max(0, Math.min(1, u)); return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };   // overshoot
const shakeAt = (t, hits, amp = 22) => { let x = 0, y = 0; for (const h of hits) { const d = t - h; if (d >= 0 && d < 0.35) { const e = (1 - d / 0.35) * amp; x += Math.sin(d * 95) * e; y += Math.cos(d * 80) * e; } } return [x, y]; };
const flashAt = (X, t, hits, W, H, col = '255,255,255') => { for (const h of hits) { const d = t - h; if (d >= 0 && d < 0.22) { X.fillStyle = `rgba(${col},${0.85 * (1 - d / 0.22)})`; X.fillRect(0, 0, W, H); } } };
function clipNames(D) { const ev = D.ev; const [la, na] = teamWords(ev.awayName || ev.awayAbbr, ev.awayLoc, ev.awayNick), [lh, nh] = teamWords(ev.homeName || ev.homeAbbr, ev.homeLoc, ev.homeNick); return { la, na: na.toUpperCase(), lh, nh: nh.toUpperCase() }; }
function clipFooterInfo(X, D, t, K, y, from) {   // venue + weather line, small, near the bottom of the hook
  const k = K.eo((t - from) / 0.4); if (k <= 0) return; X.globalAlpha = k;
  const wx = D.wx, icon = !wx ? '' : wx.indoor ? '🏟️' : wx.thunder ? '⛈️' : wx.snow ? '❄️' : wx.rain ? '🌧️' : wx.windy ? '🌬️' : wx.cold ? '🥶' : '⛅';
  if (D.venue) K.txt(`📍 ${D.venue}`, K.W / 2, y, 30, 800, '#cbd5e1', 'center', K.W - 160);
  if (wx) K.txt(`${icon} ${wx.text}${wx.inPlay ? '  ·  WEATHER GAME' : ''}`, K.W / 2, y + 48, 28, 800, wx.inPlay ? '#fbbf24' : '#94a3b8', 'center', K.W - 160);
  X.globalAlpha = 1;
}
const CLIP_HOOKS = {
  // 💥 the model's most likely score SLAMS onto the screen at frame 0, then the win % stamp, then "20,000 sims"
  slam(X, D, t, K) {
    const { W, H, txt, eo, cA, cH, A, Hm, fav } = K, M = clipModeScore(D), N = clipNames(D), [sx, sy] = shakeAt(t, [0.12, 1.25]);
    X.save(); X.translate(sx, sy);
    // speed lines bursting from the center
    X.save(); X.translate(W / 2, 760); for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + t * 0.6, r0 = 260 + ((t * 900 + i * 97) % 700); X.strokeStyle = i % 2 ? cA + '55' : cH + '55'; X.lineWidth = 6;
      X.beginPath(); X.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); X.lineTo(Math.cos(a) * (r0 + 160), Math.sin(a) * (r0 + 160)); X.stroke(); } X.restore();
    clipWeather(X, D, t, W, H);
    const k0 = easeBack((t - 0.0) / 0.32), sc = 2.6 - 1.6 * k0;
    X.globalAlpha = Math.min(1, t / 0.08); txt('THE MODEL SAYS', W / 2, 330, 42, 900, '#facc15', 'center');
    X.save(); X.translate(W / 2, 760); X.scale(sc, sc); X.font = `400 300px ${CLIP_DISPLAY}`; X.textAlign = 'center';
    const sA = String(M.a), sH = String(M.h), wA = X.measureText(sA).width, wD = X.measureText('–').width, gap = 40;
    const draw = (str, x, col) => { X.lineWidth = 14; X.strokeStyle = '#05070d'; X.lineJoin = 'round'; X.strokeText(str, x, 0); X.fillStyle = col; X.fillText(str, x, 0); };
    draw(sA, -(wD / 2 + gap + wA / 2), cA); draw('–', 0, '#e2e8f0'); draw(sH, wD / 2 + gap + X.measureText(sH).width / 2, cH); X.restore();
    X.globalAlpha = eo((t - 0.35) / 0.3);
    clipWord(X, N.na, W * 0.27, 960, 96, W * 0.42, cA, D.colA2 || '#fff', 0.1); clipWord(X, N.nh, W * 0.73, 960, 96, W * 0.42, cH, D.colH2 || '#fff', 0.1);
    txt('vs', W / 2, 948, 40, 800, '#94a3b8', 'center'); X.globalAlpha = 1;
    // winner stamp
    const k1 = (t - 1.25) / 0.28; if (k1 > 0) { const e = easeBack(k1), r = (1 - Math.min(1, k1)) * 0.5 - 0.07; X.save(); X.globalAlpha = Math.min(1, k1 * 2); X.translate(W / 2, 1190); X.rotate(r); X.scale(2 - e, 2 - e);
      K.rr(-360, -78, 720, 156, 26); X.fillStyle = fav.c; X.fill(); X.lineWidth = 8; X.strokeStyle = '#05070d'; X.stroke();
      txt(`${fav.ab} WINS ${Math.round(fav.p * 100)}%`, 0, 32, 84, 900, inkOn(fav.c), 'center'); X.restore(); }
    // 20,000 sims ticker
    const k2 = eo((t - 2.0) / 0.4); if (k2 > 0) { X.globalAlpha = k2; const cnt = Math.round(D.s.n * eo((t - 2.0) / 1.6));
      txt(`in ${cnt.toLocaleString()} simulated games`, W / 2, 1400, 46, 900, '#34d399', 'center');
      txt(`${A} ${M.a}–${M.h} ${Hm} happened ${(M.p * 100).toFixed(1)}% of the time — the single most likely score`, W / 2, 1458, 26, 700, '#94a3b8', 'center', W - 140); X.globalAlpha = 1; }
    clipFooterInfo(X, D, t, K, 1610, 2.6);
    X.restore(); flashAt(X, t, [0.1, 1.27], W, H);
  },
  // ⚔️ both team halves in full color; the wordmarks fly in from opposite corners and collide in the middle
  clash(X, D, t, K) {
    const { W, H, txt, eo, cA, cH, A, Hm } = K, N = clipNames(D), s = D.s, hit = 0.42, [sx, sy] = shakeAt(t, [hit, 2.05], 26);
    X.save(); X.translate(sx, sy);
    const pulse = 0.55 + 0.1 * Math.sin(t * 6), split = eo(t / 0.35);
    X.globalAlpha = pulse; X.fillStyle = cA; X.beginPath(); X.moveTo(0, 0); X.lineTo(W * split + 220, 0); X.lineTo(W * split - 220, H * 0.68); X.lineTo(0, H * 0.68); X.closePath(); X.fill();
    X.fillStyle = cH; X.beginPath(); X.moveTo(W, H * 0.68); X.lineTo(W, 0); X.lineTo(W * (1 - split) + 220 + W * 0.0, 0); X.lineTo(W * (1 - split) - 220, H * 0.68); X.closePath(); X.fill(); X.globalAlpha = 1;
    // dark seam + halftone stripes
    X.fillStyle = 'rgba(5,7,13,.45)'; X.fillRect(0, 0, W, H * 0.68);
    for (let i = -6; i < 16; i++) { X.strokeStyle = 'rgba(255,255,255,.05)'; X.lineWidth = 30; X.beginPath(); X.moveTo(i * 120 + (t * 160 % 120), 0); X.lineTo(i * 120 - 400 + (t * 160 % 120), H * 0.68); X.stroke(); }
    clipWeather(X, D, t, W, H);
    // wordmarks fly in and hit at `hit`
    const ka = Math.min(1, t / hit), ea = ka * ka;
    clipWord(X, N.na, -500 + (W / 2 - (-500)) * ea, 520, 200, W - 120, cA, D.colA2 || '#fff');
    clipWord(X, N.nh, W + 500 + (W / 2 - (W + 500)) * ea, 980, 200, W - 120, cH, D.colH2 || '#fff');
    if (t >= hit) { const d = t - hit; // shockwave + VS stamp
      X.save(); X.strokeStyle = `rgba(255,255,255,${Math.max(0, 0.9 - d * 1.6)})`; X.lineWidth = 18 * Math.max(0.2, 1 - d); X.beginPath(); X.arc(W / 2, 745, 60 + d * 1400, 0, Math.PI * 2); X.stroke(); X.restore();
      const e = easeBack(d / 0.3); X.save(); X.translate(W / 2, 745); X.scale(e, e); X.rotate(-0.08); X.beginPath(); X.arc(0, 0, 105, 0, Math.PI * 2); X.fillStyle = '#facc15'; X.fill(); X.lineWidth = 10; X.strokeStyle = '#05070d'; X.stroke();
        X.font = `400 120px ${CLIP_DISPLAY}`; X.textAlign = 'center'; X.fillStyle = '#05070d'; X.fillText('VS', 0, 44); X.restore(); }
    // win % race
    const kr = eo((t - 1.2) / 0.85);
    if (kr > 0) { X.globalAlpha = Math.min(1, (t - 1.2) / 0.3); const y = 1360, bw = W - 160, pa = s.pAway * kr, ph = s.pHome * kr;
      K.rr(80, y, bw, 96, 48); X.fillStyle = '#0f172a'; X.fill();
      X.save(); K.rr(80, y, bw, 96, 48); X.clip(); X.fillStyle = cA; X.fillRect(80, y, bw * pa, 96); X.fillStyle = cH; X.fillRect(80 + bw - bw * ph, y, bw * ph, 96); X.restore();
      txt(`${A} ${Math.round(pa * 100)}%`, 110, y + 64, 48, 900, inkOn(cA), 'left'); txt(`${Math.round(ph * 100)}% ${Hm}`, W - 110, y + 64, 48, 900, inkOn(cH), 'right');
      txt('CHANCE TO WIN', W / 2, y - 26, 30, 900, '#e2e8f0', 'center'); X.globalAlpha = 1; }
    if (t >= 2.05) { const e = easeBack((t - 2.05) / 0.3); X.save(); X.translate(W / 2, 1580); X.scale(e, e); txt(`${s.n.toLocaleString()} SIMULATIONS`, 0, 0, 64, 900, '#34d399', 'center'); X.restore(); }
    clipFooterInfo(X, D, t, K, 1680, 2.5);
    X.restore(); flashAt(X, t, [hit], W, H);
  },
  // 🎰 owner's pick (Nov 2026): the classic opening's team sweep + city/nickname wordmarks on top, the slot machine of real
  // sim scores below (spinning from frame 0), locking on the most likely final, then the win % pill and the venue/weather card
  slot(X, D, t, K) {
    const { W, H, txt, eo, cA, cH, A, Hm, fav, when } = K, s = D.s, M = clipModeScore(D), N = clipNames(D), stop = [1.7, 2.05], [sx, sy] = shakeAt(t, [stop[1]], 18);
    // team-colored diagonal halves sweep in (classic)
    const sw = eo(t / 0.7);
    X.save(); X.globalAlpha = 0.22; X.fillStyle = cA; X.beginPath(); X.moveTo(0, 0); X.lineTo(W * 1.25 * sw, 0); X.lineTo(W * 0.15 * sw, H * 0.4); X.lineTo(0, H * 0.4); X.closePath(); X.fill();
    X.fillStyle = cH; X.beginPath(); X.moveTo(W, H * 0.04); X.lineTo(W, H * 0.4); X.lineTo(W - W * 1.25 * sw, H * 0.4); X.lineTo(W - W * 0.15 * sw, H * 0.04); X.closePath(); X.fill(); X.restore();
    X.save(); X.translate(sx, sy);
    clipWeather(X, D, t, W, H);
    X.globalAlpha = eo(t / 0.3); txt(when.toUpperCase(), W / 2, 200, 30, 800, '#facc15', 'center'); X.globalAlpha = 1;
    // city + nickname wordmarks slide in from each side (classic look, a bit smaller to make room for the machine)
    const word = (loc, nick, col, col2, y, fromLeft, delay) => {
      const e = eo((t - delay) / 0.6); if (e <= 0) return; X.save(); X.globalAlpha = e; X.translate((fromLeft ? -1 : 1) * (1 - e) * (W + 200), 0);
      X.font = `400 140px ${CLIP_DISPLAY}`; let sz = 140; while (sz > 60 && X.measureText(nick).width > W - 140) { sz -= 6; X.font = `400 ${sz}px ${CLIP_DISPLAY}`; }
      const capH = X.measureText(nick).actualBoundingBoxAscent || sz * 0.75;
      txt(String(loc || '').toUpperCase(), W / 2, y - capH - 16, 32, 800, '#cbd5e1', 'center', W - 160);
      clipWord(X, nick, W / 2, y, sz, W - 140, col, col2);
      const uw = Math.min(W - 160, X.measureText(nick).width) * eo((t - delay - 0.35) / 0.4); X.fillStyle = col; X.fillRect(W / 2 - uw / 2, y + 22, uw, 7); X.fillStyle = col2; X.fillRect(W / 2 - uw / 2, y + 33, uw, 4);
      X.restore(); };
    word(N.la, N.na, cA, D.colA2 || '#fff', 400, true, 0.05);
    const vs = eo((t - 0.45) / 0.3); X.globalAlpha = vs; X.beginPath(); X.arc(W / 2, 478, 38, 0, Math.PI * 2); X.fillStyle = '#0f172a'; X.fill(); X.lineWidth = 3; X.strokeStyle = '#475569'; X.stroke();
    txt('@', W / 2, 492, 40, 900, '#e2e8f0', 'center'); X.globalAlpha = 1;
    word(N.lh, N.nh, cH, D.colH2 || '#fff', 680, false, 0.25);
    // the machine
    const simNo = Math.min(s.n, Math.round(s.n * Math.min(1, t / stop[1])));
    txt(`SIM #${simNo.toLocaleString()}`, W / 2, 800, 48, 900, '#facc15', 'center');
    const fx = 110, fy = 830, fw = W - 220, fh = 440; K.rr(fx, fy, fw, fh, 36); X.fillStyle = '#0b1220'; X.fill(); X.lineWidth = 10;
    const gr = X.createLinearGradient(fx, 0, fx + fw, 0); gr.addColorStop(0, cA); gr.addColorStop(1, cH); X.strokeStyle = gr; X.stroke();
    const reel = (cx, col, stopAt, final, arr, ab) => {
      X.save(); K.rr(cx - 175, fy + 30, 350, fh - 60, 24); X.clip(); X.fillStyle = '#111827'; X.fillRect(cx - 175, fy + 30, 350, fh - 60);
      const rowH = 150, mid = fy + fh / 2 + 52;
      if (t < stopAt) { const off = (t * 2400) % rowH; for (let j = -2; j <= 3; j++) { const i = (Math.floor(t * 2400 / rowH) * 13 + j * 7919) % s.n, y = mid + j * rowH + off - rowH;
          X.globalAlpha = 0.55; X.font = `400 124px ${CLIP_DISPLAY}`; X.textAlign = 'center'; X.fillStyle = col; X.fillText(String(arr[(i + s.n) % s.n]), cx, y); } X.globalAlpha = 1; }
      else { const e = easeBack((t - stopAt) / 0.25), y = mid - 34 * (1 - e); X.font = `400 172px ${CLIP_DISPLAY}`; X.textAlign = 'center'; X.lineWidth = 12; X.strokeStyle = '#05070d'; X.strokeText(String(final), cx, y); X.fillStyle = col; X.fillText(String(final), cx, y); }
      X.textAlign = 'left'; X.restore();
      K.rr(cx - 60, fy + fh - 22, 120, 44, 22); X.fillStyle = col; X.fill(); txt(ab, cx, fy + fh + 11, 28, 900, inkOn(col), 'center'); };
    reel(W / 2 - 190, cA, stop[0], M.a, s.simA, A); reel(W / 2 + 190, cH, stop[1], M.h, s.simH, Hm);
    X.fillStyle = 'rgba(250,204,21,.9)'; X.fillRect(fx + 18, fy + fh / 2 - 4, 14, 8); X.fillRect(fx + fw - 32, fy + fh / 2 - 4, 14, 8);
    if (t >= stop[1]) { const k = eo((t - stop[1]) / 0.35); X.globalAlpha = k;
      txt('MOST LIKELY FINAL', W / 2, 1365, 44, 900, '#f8fafc', 'center');
      const k2 = eo((t - stop[1] - 0.45) / 0.35); X.globalAlpha = k2; K.rr(W / 2 - 340, 1398, 680, 90, 45); X.fillStyle = fav.c; X.fill();
      txt(`${fav.ab} WINS ${Math.round(fav.p * 100)}% OF ${s.n.toLocaleString()} SIMS`, W / 2, 1457, 36, 900, inkOn(fav.c), 'center', 640); X.globalAlpha = 1; }
    // venue + weather card (classic)
    const vk = eo((t - 2.9) / 0.45);
    if ((D.venue || D.wx) && vk > 0) { X.globalAlpha = vk; const y0 = 1540, hh = D.wx ? 140 : 84; K.card(90, y0, W - 180, hh);
      txt(`📍 ${D.venue || 'Venue TBA'}`, W / 2, y0 + 54, 32, 800, '#e2e8f0', 'center', W - 240);
      if (D.wx) { const icon = D.wx.indoor ? '🏟️' : D.wx.thunder ? '⛈️' : D.wx.snow ? '❄️' : D.wx.rain ? '🌧️' : D.wx.windy ? '🌬️' : D.wx.cold ? '🥶' : '⛅';
        txt(`${icon} ${D.wx.text}${D.wx.inPlay ? '  ·  WEATHER GAME' : ''}`, W / 2, y0 + 104, 30, 800, D.wx.inPlay ? '#fbbf24' : '#94a3b8', 'center', W - 240); } X.globalAlpha = 1; }
    X.restore(); flashAt(X, t, [stop[1]], W, H, '250,204,21');
  },
};
function clipDraw(X, D, t) {
  const { ev, s, sc } = D, W = CLIP_W, H = CLIP_H, F = CLIP_FONT, A = ev.awayAbbr, Hm = ev.homeAbbr, cA = D.colA, cH = D.colH;
  const clamp01 = u => Math.max(0, Math.min(1, u)), eo = u => 1 - Math.pow(1 - clamp01(u), 3);
  const rr = (x, y, w, h, r) => { X.beginPath(); X.moveTo(x + r, y); X.arcTo(x + w, y, x + w, y + h, r); X.arcTo(x + w, y + h, x, y + h, r); X.arcTo(x, y + h, x, y, r); X.arcTo(x, y, x + w, y, r); X.closePath(); };
  const txt = (str, x, y, size, weight = 700, color = '#f1f5f9', align = 'left', maxW = 0) => { let sz = size; X.font = `${weight} ${sz}px ${F}`; if (maxW) while (sz > 12 && X.measureText(str).width > maxW) { sz -= 2; X.font = `${weight} ${sz}px ${F}`; } X.fillStyle = color; X.textAlign = align; X.textBaseline = 'alphabetic'; X.fillText(str, x, y); };
  // closing call to action: a compact "Who you got?" pill + a comment prompt under it
  const cta = y => { const w = 560, x = (W - w) / 2; rr(x, y, w, 84, 42); const gg = X.createLinearGradient(x, 0, x + w, 0); gg.addColorStop(0, '#10b981'); gg.addColorStop(1, '#0ea5e9'); X.fillStyle = gg; X.fill();
    txt('Who you got?', W / 2, y + 56, 38, 900, '#04120c', 'center'); txt('💬 Drop your pick in the comments 👇', W / 2, y + 128, 28, 700, '#cbd5e1', 'center'); };
  const card = (x, y, w, h) => { rr(x, y, w, h, 26); X.fillStyle = 'rgba(15,23,42,.82)'; X.fill(); X.strokeStyle = 'rgba(148,163,184,.18)'; X.lineWidth = 2; X.stroke(); };
  // background
  const g = X.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1222'); g.addColorStop(1, '#05070d'); X.fillStyle = g; X.fillRect(0, 0, W, H);
  const glow = (x, y, r, c) => { const rg = X.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c + '33'); rg.addColorStop(1, c + '00'); X.fillStyle = rg; X.fillRect(0, 0, W, H); };
  glow(120, 260, 700, cA); glow(960, 1500, 760, cH);
  // brand + footer
  if (CLIP.logo?.complete && CLIP.logo.naturalWidth) X.drawImage(CLIP.logo, 46, 46, 64, 64);
  txt('ModelCitizens', 124, 92, 34, 800); txt(`${ev.sport} · ${s.n.toLocaleString()} SIMS`, W - 46, 92, 26, 700, '#94a3b8', 'right');
  txt('Simulation by ModelCitizens · analytics, not betting advice', W / 2, H - 34, 22, 600, '#64748b', 'center');
  const TT = D.times || CLIP_T, T0 = TT.hook, T1 = T0 + TT.model, T2 = T1 + TT.dist, T3 = T2 + TT.game, T4 = T3 + TT.final, fav = s.pHome >= s.pAway ? { ab: Hm, p: s.pHome, c: cH } : { ab: A, p: s.pAway, c: cA };
  const when = ev.start ? new Date(ev.start).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  const HS = D.hookStyle || STORE.clipHook || 'slot';   // owner's pick (Nov 2026): slot machine + classic names
  if (t < T0 && HS !== 'classic' && CLIP_HOOKS[HS]) { CLIP_HOOKS[HS](X, D, t, { W, H, txt, rr, card, eo, clamp01, cA, cH, A, Hm, when, fav, T0 }); return; }
  if (t < T0) {   // ---- hook: logos front and center, venue + weather, then the sim count
    const u = t / T0, k = eo(u * 2.2);
    // team-colored diagonal halves sweep in behind everything
    const sw = eo(clamp01(t / 0.7));
    X.save(); X.globalAlpha = 0.22; X.fillStyle = cA; X.beginPath(); X.moveTo(0, 0); X.lineTo(W * 1.25 * sw, 0); X.lineTo(W * 0.15 * sw, H * 0.62); X.lineTo(0, H * 0.62); X.closePath(); X.fill();
    X.fillStyle = cH; X.beginPath(); X.moveTo(W, H * 0.12); X.lineTo(W, H * 0.62); X.lineTo(W - W * 1.25 * sw, H * 0.62); X.lineTo(W - W * 0.15 * sw, H * 0.12); X.closePath(); X.fill(); X.restore();
    clipWeather(X, D, t, W, H);
    X.globalAlpha = k; txt(when.toUpperCase(), W / 2, 230, 32, 800, '#facc15', 'center');
    // team wordmarks: city small, nickname huge in a heavy condensed font, team color with a 3-D shadow in its 2nd color
    const word = (loc, nick, col, col2, y, fromLeft, delay) => {
      const e = eo(clamp01((t - delay) / 0.7)), dx = (fromLeft ? -1 : 1) * (1 - e) * (W + 200);
      X.save(); X.globalAlpha = e; X.translate(dx, 0);
      let sz = 190; X.font = `400 ${sz}px ${CLIP_DISPLAY}`; const N = String(nick || '').toUpperCase();
      while (sz > 70 && X.measureText(N).width > W - 120) { sz -= 6; X.font = `400 ${sz}px ${CLIP_DISPLAY}`; }
      const capH = X.measureText(N).actualBoundingBoxAscent || sz * 0.75;   // the city sits just above the nickname's real height
      txt(String(loc || '').toUpperCase(), W / 2, y - capH - 22, 40, 800, '#cbd5e1', 'center', W - 160);
      X.font = `400 ${sz}px ${CLIP_DISPLAY}`;
      X.textAlign = 'center'; X.save(); X.transform(1, 0, -0.12, 1, y * 0.12, 0);   // slight forward lean
      X.fillStyle = col2; X.fillText(N, W / 2 + 9, y + 9);                         // 3-D shadow in the 2nd color
      X.lineJoin = 'round'; X.lineWidth = 10; X.strokeStyle = '#05070d'; X.strokeText(N, W / 2, y);
      X.fillStyle = col; X.fillText(N, W / 2, y); X.restore();
      const uw = Math.min(W - 160, X.measureText(N).width) * eo(clamp01((t - delay - 0.4) / 0.5));
      X.fillStyle = col; X.fillRect(W / 2 - uw / 2, y + 30, uw, 8); X.fillStyle = col2; X.fillRect(W / 2 - uw / 2, y + 42, uw, 5);
      X.restore(); X.textAlign = 'left'; };
    const [la, na] = teamWords(ev.awayName || A, ev.awayLoc, ev.awayNick), [lh, nh] = teamWords(ev.homeName || Hm, ev.homeLoc, ev.homeNick);
    word(la, na, cA, D.colA2 || '#ffffff', 560, true, 0.15);
    const vs = eo(clamp01((t - 0.75) / 0.35)); X.globalAlpha = vs; X.beginPath(); X.arc(W / 2, 668, 44, 0, Math.PI * 2); X.fillStyle = '#0f172a'; X.fill(); X.lineWidth = 3; X.strokeStyle = '#475569'; X.stroke();
    txt('@', W / 2, 684, 46, 900, '#e2e8f0', 'center'); X.globalAlpha = k;
    word(lh, nh, cH, D.colH2 || '#ffffff', 965, false, 0.45);
    // venue + weather card
    const vk = eo(clamp01((t - 1.3) / 0.5));
    if (D.venue || D.wx) { X.globalAlpha = vk; const y0 = 1055, hh = D.wx ? 150 : 90; card(90, y0, W - 180, hh);
      txt(`📍 ${D.venue || 'Venue TBA'}`, W / 2, y0 + 58, 34, 800, '#e2e8f0', 'center', W - 240);
      if (D.wx) { const icon = D.wx.indoor ? '🏟️' : D.wx.thunder ? '⛈️' : D.wx.snow ? '❄️' : D.wx.rain ? '🌧️' : D.wx.windy ? '🌬️' : D.wx.cold ? '🥶' : '⛅';
        txt(`${icon} ${D.wx.text}`, W / 2, y0 + 112, 32, 800, D.wx.inPlay ? '#fbbf24' : '#94a3b8', 'center', W - 240);
        if (D.wx.inPlay) { const bk = eo(clamp01((t - 1.8) / 0.4)); X.globalAlpha = vk * bk; rr(W / 2 - 170, y0 + hh + 18, 340, 56, 28); X.fillStyle = '#f59e0b'; X.fill(); txt('WEATHER GAME', W / 2, y0 + hh + 57, 28, 900, '#1c1003', 'center'); } } }
    // the sim count
    const ck = eo(clamp01((t - 1.7) / 0.5)); X.globalAlpha = ck;
    const cy0 = D.wx?.inPlay ? 1400 : D.venue || D.wx ? 1340 : 1210;
    txt('We simulated it', W / 2, cy0, 54, 900, '#f8fafc', 'center');
    const cnt = Math.round(s.n * eo(clamp01((t - 1.9) / (T0 - 2.6))));
    txt(cnt.toLocaleString(), W / 2, cy0 + 165, 150, 900, '#34d399', 'center'); txt('TIMES', W / 2, cy0 + 250, 46, 900, '#f8fafc', 'center');
    for (let j = 0; j < 6; j++) { const i = (Math.floor(t * 9) * 7 + j * 3517) % s.n; txt(`${A} ${s.simA[i]} – ${s.simH[i]} ${Hm}`, 200 + (j % 3) * 340, cy0 + 325 + Math.floor(j / 3) * 50, 26, 700, '#64748b', 'center'); }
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
  const per = sc.per, items = sc.items, gu = clamp01((t - T2) / TT.game), tg = Math.min(1, clipWarpInv(D.warp, Math.min(1, gu * 1.03)));   // slow motion around hype moments
  let a = 0, h = 0, last = [], bannerIt = null; const worm = [[0, 0]];
  for (const it of items) { if (it.t > tg) break; if (it.side === 'a') a += it.pts; else h += it.pts; worm.push([it.t, h - a]); last.push(it); if (it.banner && (tg - it.t) * TT.game < 1.4) bannerIt = it; }
  if (bannerIt && sc.hype?.some(x => Math.abs(x.t - bannerIt.t) < 0.003)) bannerIt = null;   // the big hype callout covers this play
  if (t >= T3) { a = sc.A; h = sc.H; }
  const q = Math.min(per.n, Math.floor(tg * per.n) + 1), done = t >= T3, NB = sc.nba, NF = sc.nfl;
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
    if (u > 2 && yB < H - 200) { X.globalAlpha = eo((u - 2) / 0.5); cta(Math.min(H - 200, yB + 40)); X.globalAlpha = 1; }
    return;
  }
  // NBA court with every shot so far (made = dot, miss = ring, the latest one labeled). Drawn as a vertical court (away
  // shoots at the top basket) and rotated for the horizontal version; returns the index of the latest shot.
  const nbaCourt = (ccx, ccy, ft, horiz, tq) => {
    const P = NB.plays, pt = (x, y) => horiz ? [ccx + y * ft, ccy - x * ft] : [ccx + x * ft, ccy + y * ft];
    X.save(); X.translate(ccx, ccy); if (horiz) X.rotate(-Math.PI / 2);
    const top = -47 * ft, bot = 47 * ft, cw = 50 * ft, L = -cw / 2;
    const wood = X.createLinearGradient(0, top, 0, bot); wood.addColorStop(0, '#b7793f'); wood.addColorStop(1, '#a86a33'); X.fillStyle = wood; X.fillRect(L, top, cw, 94 * ft);
    X.globalAlpha = 0.55; X.fillStyle = cA; X.fillRect(-8 * ft, top, 16 * ft, 19 * ft); X.fillStyle = cH; X.fillRect(-8 * ft, bot - 19 * ft, 16 * ft, 19 * ft); X.globalAlpha = 1;
    X.strokeStyle = 'rgba(255,255,255,.9)'; X.lineWidth = 3; X.strokeRect(L, top, cw, 94 * ft);
    X.beginPath(); X.moveTo(L, 0); X.lineTo(L + cw, 0); X.stroke(); X.beginPath(); X.arc(0, 0, 6 * ft, 0, Math.PI * 2); X.stroke();
    for (const [base, dir] of [[top, 1], [bot, -1]]) {
      X.strokeRect(-8 * ft, dir > 0 ? base : base - 19 * ft, 16 * ft, 19 * ft);
      X.beginPath(); X.arc(0, base + dir * 19 * ft, 6 * ft, 0, Math.PI * 2); X.stroke();
      const hy = base + dir * 5.25 * ft, ang = Math.acos(22 / 23.75);
      X.beginPath(); X.moveTo(-22 * ft, base); X.lineTo(-22 * ft, hy + dir * Math.sin(ang) * 23.75 * ft);
      if (dir > 0) X.arc(0, hy, 23.75 * ft, Math.PI - ang, ang, true); else X.arc(0, hy, 23.75 * ft, Math.PI + ang, -ang, false);
      X.lineTo(22 * ft, base); X.stroke();
      X.fillStyle = '#fff'; X.fillRect(-3 * ft, base + dir * 4 * ft - 2, 6 * ft, 4); X.beginPath(); X.arc(0, hy, 0.9 * ft, 0, Math.PI * 2); X.strokeStyle = '#f97316'; X.lineWidth = 4; X.stroke(); X.strokeStyle = 'rgba(255,255,255,.9)'; X.lineWidth = 3;
    }
    const spot = (x, i) => { const r = mulberry32((hashStr(ev.eventId) + i * 2654435761) >>> 0), three = x.kind === 'make' ? x.pts === 3 : !!x.three;
      let fx2, fy2; if (x.kind === 'ft') { fx2 = 0; fy2 = 15 + 5.25; }
      else if (three) { const th = (r() * 2 - 1) * 1.35; if (Math.abs(th) > 1.18) { fx2 = Math.sign(th) * 22.4; fy2 = 3 + r() * 8; } else { fx2 = Math.sin(th) * 24.2; fy2 = 5.25 + Math.cos(th) * 24.2; } }
      else { const rim = r() < 0.6, d = rim ? r() * 4 : 8 + r() * 11, th = (r() * 2 - 1) * 1.3; fx2 = Math.sin(th) * d; fy2 = 5.25 + Math.cos(th) * d; }
      return x.side === 'a' ? [fx2, -47 + fy2] : [-fx2, 47 - fy2]; };
    const dotR = Math.max(7, ft * 1.05);
    let lastShot = -1;
    P.forEach((x, i) => { if (x.t > tq || !['make', 'miss', 'ft'].includes(x.kind)) return; lastShot = i;
      const [sx, sy2] = spot(x, i), c = x.side === 'a' ? cA : cH; X.beginPath(); X.arc(sx * ft, sy2 * ft, dotR, 0, Math.PI * 2);
      if (x.kind === 'miss') { X.strokeStyle = c; X.lineWidth = 4; X.stroke(); } else { X.fillStyle = c; X.fill(); X.strokeStyle = '#fff'; X.lineWidth = 2; X.stroke(); } });
    X.restore();
    if (!horiz) { txt(A, ccx, ccy - 6 * ft - 18, 40, 900, 'rgba(255,255,255,.85)', 'center'); txt(Hm, ccx, ccy + 6 * ft + 52, 40, 900, 'rgba(255,255,255,.85)', 'center'); }
    else { txt(A, ccx - 6 * ft - 22, ccy + 14, 36, 900, 'rgba(255,255,255,.85)', 'right'); txt(Hm, ccx + 6 * ft + 22, ccy + 14, 36, 900, 'rgba(255,255,255,.85)'); }
    if (lastShot >= 0) { const x = P[lastShot], [lx0, ly0] = spot(x, lastShot), [px, py] = pt(lx0, ly0), age = (tq - x.t) / per.n * TT.game, c = x.side === 'a' ? cA : cH, mk = x.kind !== 'miss';
      X.globalAlpha = clamp01(1.2 - age); X.beginPath(); X.arc(px, py, dotR * 2.2 + 26 * clamp01(age / 0.5), 0, Math.PI * 2); X.strokeStyle = mk ? '#fff' : c; X.lineWidth = 5; X.stroke();
      const lab = `${mk ? `+${x.kind === 'ft' ? x.pts : x.pts + (x.and1 ? 1 : 0)} ` : 'miss · '}${x.shooter?.short || ''}`; X.font = `900 34px ${F}`;
      const lw = X.measureText(lab).width + 36, ext = horiz ? [ccx - 47 * ft, ccx + 47 * ft] : [ccx - 25 * ft, ccx + 25 * ft], lx = clamp(px - lw / 2, ext[0] + 6, ext[1] - lw - 6);
      const ly = horiz ? (py < ccy ? py + 26 : py - 80) : py + (x.side === 'a' ? 30 : -84);
      rr(lx, ly, lw, 54, 14); X.fillStyle = c; X.fill(); txt(lab, lx + lw / 2, ly + 39, 34, 900, '#fff', 'center'); X.globalAlpha = 1; }
    return lastShot;
  };
  // ---- 1st half (NBA/NFL): the broadcast look — scoreboard, the court / field with the action, last plays.
  //      2nd half switches to the stats views below (NBA live box score, NFL field + leaders).
  if ((NB || NF) && !done && tg < 0.5) {
    const tq = Math.min(per.n - 1e-6, tg * per.n);
    txt(`${D.label} · 1ST HALF`, W / 2, 205, 30, 900, '#facc15', 'center');
    const sy = 230; card(60, sy, W - 120, 170);
    rr(60, sy, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cA + '40'; X.fill(); rr(W / 2 + 80, sy, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cH + '40'; X.fill();
    txt(A, 100, sy + 70, 46, 900, '#fff'); txt(String(a), W / 2 - 110, sy + 135, 100, 900, '#fff', 'right');
    txt(Hm, W - 100, sy + 70, 46, 900, '#fff', 'right'); txt(String(h), W / 2 + 110, sy + 135, 100, 900, '#fff');
    const clk = sbClock(tq, per).split(' '); txt(clk[0], W / 2, sy + 72, 34, 900, '#e2e8f0', 'center'); txt(clk[1] || '', W / 2, sy + 118, 30, 700, '#94a3b8', 'center');
    const cy0 = 425, ch = 1100; card(60, cy0, W - 120, ch);
    const feedIdx = [], feedTxt = NB ? NB.text : NF.text, P = NB ? NB.plays : NF.plays;
    if (NB) {
      const ft = (ch - 40) / 94, cw = 50 * ft, L = W / 2 - cw / 2, lastShot = nbaCourt(W / 2, cy0 + ch / 2, ft, false, tq);
      // who's on the floor, down each side of the court
      const five = (sd, x0, al) => { const c = sd === 'a' ? cA : cH, ppl = sbNbaFive(NB.T[sd], tq), sh = lastShot >= 0 && P[lastShot].side === sd ? P[lastShot].shooter?.id : null;
        txt(sd === 'a' ? A : Hm, x0, cy0 + 70, 34, 900, c, al); txt('ON FLOOR', x0, cy0 + 102, 18, 800, '#94a3b8', al);
        ppl.forEach((p, i) => { const yy = cy0 + 160 + i * 96, on = p.id === sh;
          X.beginPath(); X.arc(al === 'left' ? x0 + 26 : x0 - 26, yy, 26, 0, Math.PI * 2); X.fillStyle = on ? '#fff' : c; X.fill();
          txt(p.jersey || '', al === 'left' ? x0 + 26 : x0 - 26, yy + 10, 26, 900, on ? c : '#0b1220', 'center');
          txt(p.short || p.name, x0, yy + 62, 24, on ? 900 : 700, on ? '#fff' : '#cbd5e1', al, L - 90); }); };
      five('a', 84, 'left'); five('h', W - 84, 'right');
      for (let i = P.length - 1; i >= 0 && feedIdx.length < 3; i--) if (P[i].t <= tq && (P[i].kind === 'make' || P[i].kind === 'ft' || P[i].kind === 'miss')) feedIdx.push(i);
    } else {
      // vertical field, camera following the ball; away drives up the screen. Dots line up at the line of scrimmage.
      const fx = 80, fw = W - 160, py0 = cy0 + 20, ph = ch - 40, ppy = fw / 53.3, cyM = py0 + ph / 2;
      let ci = 0; for (let i = 1; i < P.length; i++) { if (P[i].t > tq) break; ci = i; }
      const absY = (sd, y) => sd === 'a' ? y : 100 - y, cur = P[ci], y0 = cur.y0 ?? 50;
      const endY = cur.kind === 'pass' ? (cur.comp ? y0 + cur.gain : y0) : cur.kind === 'run' ? y0 + cur.gain : cur.kind === 'punt' ? Math.min(100, y0 + cur.dist) : cur.kind === 'fg' || cur.kind === 'xp' ? 110 : cur.kind === 'safetyplay' ? -2 : y0;
      const nextT = P[ci + 1]?.t ?? per.n, fr = ci ? eo((tq - cur.t) / Math.max(1e-6, (nextT - cur.t) * 0.75)) : 0;
      const os = cur.kind === 'safetypts' ? (cur.side === 'a' ? 'h' : 'a') : cur.kind === 'toss' ? cur.recv : cur.side, d = os === 'a' ? 1 : -1;
      const L0 = cur.kind === 'toss' || cur.kind === 'safetypts' ? 35 : absY(cur.side, Math.min(100, y0)), B1 = cur.kind === 'toss' || cur.kind === 'safetypts' ? 35 : absY(cur.side, y0 + (endY - y0) * fr);
      const cam = clamp(L0 + (B1 - L0) * 0.5, 20, 80), SY = Y => cyM - (Y - cam) * ppy, SX = dx => W / 2 + dx * ppy;
      X.save(); rr(fx, py0, fw, ph, 14); X.clip();
      X.fillStyle = '#15803d'; X.fillRect(fx, py0, fw, ph);
      for (let yd = -10; yd < 110; yd += 5) { const ya = SY(yd + 5), yb = SY(yd); if (yb < py0 || ya > py0 + ph) continue; X.fillStyle = (Math.floor((yd + 10) / 5) % 2) ? '#166534' : '#15803d'; X.fillRect(fx, ya, fw, yb - ya); }
      X.globalAlpha = 0.85; X.fillStyle = cA; X.fillRect(fx, SY(0), fw, SY(-10) - SY(0)); X.fillStyle = cH; X.fillRect(fx, SY(110), fw, SY(100) - SY(110)); X.globalAlpha = 1;
      txt(ev.awayName ? ev.awayName.split(' ').pop().toUpperCase() : A, W / 2, SY(-5) + 24, 66, 900, 'rgba(255,255,255,.92)', 'center');
      txt(ev.homeName ? ev.homeName.split(' ').pop().toUpperCase() : Hm, W / 2, SY(105) + 24, 66, 900, 'rgba(255,255,255,.92)', 'center');
      X.fillStyle = 'rgba(255,255,255,.75)';
      for (let yd = 0; yd <= 100; yd += 5) { const yy = SY(yd); X.fillRect(fx, yy - (yd % 10 ? 1 : 2), fw, yd % 10 ? 2 : 4); }
      for (let yd = 1; yd < 100; yd++) { const yy = SY(yd); for (const hx of [-3.08, 3.08]) X.fillRect(SX(hx) - 10, yy - 1, 20, 2); X.fillRect(fx + 6, yy - 1, 16, 2); X.fillRect(fx + fw - 22, yy - 1, 16, 2); }
      for (let yd = 10; yd < 100; yd += 10) { const lab = String(yd <= 50 ? yd : 100 - yd); for (const [sx, rot] of [[fx + 70, -Math.PI / 2], [fx + fw - 70, Math.PI / 2]]) { X.save(); X.translate(sx, SY(yd)); X.rotate(rot); txt(lab, 0, 16, 46, 900, 'rgba(255,255,255,.8)', 'center'); X.restore(); } }
      for (const gy of [-10, 110]) { const yy = SY(gy); X.fillStyle = '#facc15'; X.fillRect(SX(-3.1), yy - 4, SX(3.1) - SX(-3.1), 8); X.fillRect(W / 2 - 4, yy, 8, gy < 0 ? 26 : -26); }
      const showForm = ['pass', 'run', 'int', 'fum', 'punt', 'downs', 'fg', 'xp', 'two', 'safetyplay'].includes(cur.kind);
      if (showForm) {
        X.fillStyle = '#60a5fa'; X.fillRect(fx, SY(L0) - 2, fw, 4);
        if (cur.kind !== 'fg' && cur.kind !== 'xp' && cur.kind !== 'punt') { X.globalAlpha = 0.85; X.fillStyle = '#facc15'; X.fillRect(fx, SY(Math.min(100, L0 + d * 10)) - 2, fw, 4); X.globalAlpha = 1; }
        const Tm = NF.T[os], oc = os === 'a' ? cA : cH, dc = os === 'a' ? cH : cA, carrier = cur.kind === 'run' || cur.kind === 'fum' ? cur.who : cur.kind === 'pass' ? cur.to : null;
        const skill = [Tm.qb, Tm.rush[0], Tm.tgt[0], Tm.tgt[1], Tm.tgt[2] || null, Tm.tgt.find(p => /TE/.test(p.slot)) || Tm.tgt[3] || null];
        const OFF = [[-4.5, -1], [-2.2, -1], [0, -1], [2.2, -1], [4.5, -1], [0, -5], [2.5, -7], [-19, -1], [19, -1], [-13, -1.5], [7, -1.5]];   // OL×5, QB, RB, WR, WR, slot, TE
        const DEF = [[-5, 1.2], [-1.8, 1.2], [1.8, 1.2], [5, 1.2], [-7, 5], [0, 5.5], [7, 5], [-19, 6], [19, 6], [-9, 13], [9, 13]];
        const ballY = B1, ballX = 0;
        const dot = (x, y, c, num, ring) => { X.beginPath(); X.arc(x, y + 6, 17, 0, Math.PI * 2); X.fillStyle = 'rgba(0,0,0,.3)'; X.fill(); X.beginPath(); X.arc(x, y, 17, 0, Math.PI * 2); X.fillStyle = c; X.fill(); X.strokeStyle = ring || '#fff'; X.lineWidth = ring ? 5 : 2.5; X.stroke(); if (num) txt(String(num), x, y + 7, 18, 900, '#fff', 'center'); };
        DEF.forEach(([dx, dy]) => { const y = L0 + d * dy, tx = dx + (ballX - dx) * 0.45 * fr, ty = y + (ballY - y) * 0.45 * fr; dot(SX(tx), SY(ty), dc, '', null); });
        OFF.forEach(([dx, dy], k) => { const p = k >= 5 ? skill[k - 5] : null, y = L0 + d * dy;
          let px = SX(dx), pyy = SY(y + d * Math.min(2, Math.abs(B1 - L0)) * fr * 0.3);
          if (p && carrier && p === carrier) { pyy = SY(ballY); px = SX(dx * (1 - fr)); }
          dot(px, pyy, oc, p?.jersey || '', p && p === carrier ? '#facc15' : null);
          if (p && p === carrier && fr > 0.05) { X.font = `900 28px ${F}`; const lab = p.short || p.name, lw = X.measureText(lab).width + 28; rr(px - lw / 2, pyy - 66, lw, 42, 12); X.fillStyle = 'rgba(2,6,23,.8)'; X.fill(); txt(lab, px, pyy - 36, 28, 900, '#fff', 'center'); } });
        // the ball: from the QB to the receiver on passes, with the carrier on runs
        let bx = SX(0), by = SY(ballY), lift = 0;
        if (cur.kind === 'pass' && cur.comp) { const q = clamp01(fr / 0.6), qy = L0 - d * 5; by = SY(qy + (ballY - qy) * q); bx = SX(0); lift = Math.sin(Math.PI * q) * 60; }
        else if (cur.kind === 'pass') { bx = SX(0); by = SY(L0 - d * 5 + d * 12 * fr); lift = Math.sin(Math.PI * fr) * 40; }
        else if (cur.kind === 'fg' || cur.kind === 'xp' || cur.kind === 'punt') { by = SY(L0 + (B1 - L0) * fr); lift = Math.sin(Math.PI * fr) * 90; }
        X.beginPath(); X.ellipse(bx, by + 8, 14, 5, 0, 0, Math.PI * 2); X.fillStyle = 'rgba(0,0,0,.35)'; X.fill();
        X.beginPath(); X.ellipse(bx, by - lift, 11, 17, 0, 0, Math.PI * 2); X.fillStyle = '#a0522d'; X.fill(); X.strokeStyle = '#fff'; X.lineWidth = 3; X.stroke();
      }
      X.restore();
      X.strokeStyle = 'rgba(255,255,255,.8)'; X.lineWidth = 3; rr(fx, py0, fw, ph, 14); X.stroke();
      if (bannerIt) { const age = (tg - bannerIt.t) * TT.game, kb = eo(age / 0.25) * (age > 1.1 ? clamp01((1.4 - age) / 0.3) : 1), bc = bannerIt.turn ? (bannerIt.side === 'a' ? cH : cA) : bannerIt.side === 'a' ? cA : cH;
        X.globalAlpha = kb; rr(160, py0 + 40, W - 320, 110, 28); X.fillStyle = bc; X.fill(); txt(bannerIt.banner, W / 2, py0 + 118, 62, 900, '#fff', 'center'); X.globalAlpha = 1; }
      const spotTxt = y0 >= 100 ? 'in the end zone' : y0 === 50 ? 'at midfield' : y0 < 50 ? `at own ${Math.round(y0)}` : `at opp ${Math.round(100 - y0)}`;
      X.font = `900 30px ${F}`; const chip = `${os === 'a' ? A : Hm} ball ${cur.kind === 'toss' ? '· kickoff' : spotTxt}`, cwid = X.measureText(chip).width + 40;
      rr(W / 2 - cwid / 2, py0 + ph - 64, cwid, 48, 24); X.fillStyle = 'rgba(2,6,23,.82)'; X.fill(); txt(chip, W / 2, py0 + ph - 30, 30, 900, os === 'a' ? cA : cH, 'center');
      for (let i = ci; i >= 1 && feedIdx.length < 3; i--) if (NF.text[i]) feedIdx.push(i);
    }
    // last plays
    const fy3 = cy0 + ch + 20; card(60, fy3, W - 120, 175);
    feedIdx.forEach((i, j) => { const x = P[i]; X.globalAlpha = j ? 0.72 - j * 0.15 : 1; X.fillStyle = x.side === 'a' ? cA : cH; X.fillRect(96, fy3 + 22 + j * 50, 8, 36);
      txt(feedTxt[i], 122, fy3 + 50 + j * 50, j ? 27 : 31, j ? 600 : 800, '#f1f5f9', 'left', W - 240); }); X.globalAlpha = 1;
    return;
  }
  if (NB && !done) {   // ---- NBA live (2nd half): scoreboard with clock, last plays, the 10 players on the floor, line score
    const tq = Math.min(per.n - 1e-6, tg * per.n), box = {}, lastAt = {}; let last2 = [];
    NB.plays.forEach((x, i) => { if (x.t > tq) return; for (const p of clipCredit(box, x)) if (p) lastAt[p.id] = x.t; last2.push(i); });
    last2 = last2.slice(-3);
    const hot = new Set(Object.keys(lastAt).filter(id => (tq - lastAt[id]) / per.n * TT.game < 0.7));
    txt(tg < 0.5 ? D.label : `${D.label} · 2ND HALF`, W / 2, 205, 30, 900, '#facc15', 'center', W - 120);
    const sy = 230; card(60, sy, W - 120, 170);
    rr(60, sy, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cA + '40'; X.fill(); rr(W / 2 + 80, sy, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cH + '40'; X.fill();
    txt(A, 100, sy + 70, 46, 900, '#fff'); txt(String(a), W / 2 - 110, sy + 135, 100, 900, '#fff', 'right');
    txt(Hm, W - 100, sy + 70, 46, 900, '#fff', 'right'); txt(String(h), W / 2 + 110, sy + 135, 100, 900, '#fff');
    const clk = sbClock(tq, per).split(' '); txt(clk[0], W / 2, sy + 72, 34, 900, '#e2e8f0', 'center'); txt(clk[1] || '', W / 2, sy + 118, 30, 700, '#94a3b8', 'center');
    // the court stays on screen (horizontal, shot chart), with the latest play under it
    const cy2 = sy + 190, cft = (W - 160) / 94; card(60, cy2, W - 120, 50 * cft + 100);
    nbaCourt(W / 2, cy2 + 20 + 25 * cft, cft, true, tq);
    if (last2.length) { const i = last2[last2.length - 1], x = NB.plays[i]; X.fillStyle = x.side === 'a' ? cA : cH; X.fillRect(96, cy2 + 50 * cft + 38, 8, 40); txt(NB.text[i], 122, cy2 + 50 * cft + 70, 30, 800, '#f1f5f9', 'left', W - 240); }
    const fy2 = cy2 + 50 * cft + 100 - 178;   // box tables start under the court card
    const sortF = sd => { const f = sbNbaFive(NB.T[sd], tq), order = [...NB.T[sd].starters, ...NB.T[sd].bench]; return f.slice().sort((x, y) => order.indexOf(x) - order.indexOf(y)); };
    const yA = boxTable('a', fy2 + 200, sortF('a'), box, false, hot);
    const yB = boxTable('h', yA + 22, sortF('h'), box, false, hot);
    return;
  }
  // ---- NFL: the field during the game, the top performers for both teams after the final card
  const nflName = (p, sz, wt, mw) => { X.font = `${wt} ${sz}px ${F}`; let n = p.name; if (X.measureText(n).width > mw * 1.12) { const w = n.split(' '); if (w.length > 1) n = w[0][0] + '. ' + w.slice(1).join(' '); } return n; };
  const nflScore = (y, big) => { card(60, y, W - 120, big ? 170 : 110);
    if (big) { rr(60, y, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cA + '40'; X.fill(); rr(W / 2 + 80, y, (W - 120) / 2 - 80, 170, 26); X.fillStyle = cH + '40'; X.fill(); } };
  if (NF && t >= T4) {   // ---- top performers, both teams
    const u = t - T4, k = eo(u / 0.5), B = NF.final; X.globalAlpha = k;
    txt('FINAL · TOP PERFORMERS', W / 2, 205, 32, 900, '#facc15', 'center');
    nflScore(230, false); txt(`${A}  ${sc.A}`, W / 2 - 60, 305, 58, 900, cA, 'right'); txt('–', W / 2, 303, 44, 700, '#64748b', 'center'); txt(`${sc.H}  ${Hm}`, W / 2 + 60, 305, 58, 900, cH);
    X.globalAlpha = 1;
    const COLX = [640, 770, 870, 960];
    const team = (sd, y, d0) => {
      const Tm = NF.T[sd], c = sd === 'a' ? cA : cH, nm = sd === 'a' ? (ev.awayName || A) : (ev.homeName || Hm), b = id => B[id] || {};
      const rush = Tm.all.filter(p => b(p.id).car).sort((x, y2) => b(y2.id).ry - b(x.id).ry).slice(0, 2);
      const recv = Tm.all.filter(p => b(p.id).rec).sort((x, y2) => b(y2.id).cy - b(x.id).cy).slice(0, 3);
      const secs = [['PASSING', ['C/ATT', 'YDS', 'TD', 'INT'], [Tm.qb], p => { const q = b(p.id); return [`${q.c || 0}/${q.a || 0}`, q.py || 0, q.ptd || 0, q.int || 0]; }],
        ['RUSHING', ['CAR', 'YDS', 'TD', 'LNG'], rush, p => { const q = b(p.id); return [q.car || 0, q.ry || 0, q.rtd || 0, q.lr || 0]; }],
        ['RECEIVING', ['REC', 'YDS', 'TD', 'LNG'], recv, p => { const q = b(p.id); return [q.rec || 0, q.cy || 0, q.ctd || 0, q.lc || 0]; }]];
      const rows = secs.reduce((n, x) => n + Math.max(1, x[2].length), 0), h2 = 62 + secs.length * 40 + rows * 46 + 62;
      card(60, y, W - 120, h2); rr(60, y, 12, h2, 6); X.fillStyle = c; X.fill();
      txt(nm.toUpperCase(), 96, y + 44, 30, 900, c, 'left', W - 220);
      let yy = y + 62, r = 0;
      for (const [lab, cols, ppl, val] of secs) {
        X.globalAlpha = eo((u - d0 - r * 0.06) / 0.4);
        txt(lab, 96, yy + 30, 22, 900, '#94a3b8'); cols.forEach((cl, i) => txt(cl, COLX[i], yy + 30, 22, 800, '#94a3b8', 'center')); yy += 40;
        if (!ppl.length) { txt('—', 96, yy + 34, 28, 700, '#64748b'); yy += 46; r++; continue; }
        for (const p of ppl) { X.globalAlpha = eo((u - d0 - r * 0.06) / 0.4); r++;
          txt(nflName(p, 30, 800, 470), 96, yy + 34, 30, 800, '#f1f5f9', 'left', 470);
          val(p).forEach((v, i) => txt(String(v), COLX[i], yy + 34, 30, i === 1 ? 900 : 700, i === 1 ? '#fff' : String(v) === '0' || v === '0/0' ? '#64748b' : '#e2e8f0', 'center')); yy += 46; }
      }
      X.globalAlpha = eo((u - d0 - r * 0.06) / 0.4);
      let py = 0, ry = 0; for (const p of Tm.all) { py += b(p.id).py || 0; ry += b(p.id).ry || 0; }
      X.fillStyle = 'rgba(148,163,184,.25)'; X.fillRect(96, yy + 6, W - 192, 2);
      txt(`TOTAL ${py + ry} YDS  ·  PASS ${py}  ·  RUSH ${ry}  ·  TURNOVERS ${NF.to[sd] || 0}`, W / 2, yy + 46, 26, 900, '#cbd5e1', 'center', W - 200);
      X.globalAlpha = 1; return y + h2;
    };
    const yA = team('a', 370, 0.15), yB = team('h', yA + 26, 0.6);
    if (u > 2 && yB < H - 200) { X.globalAlpha = eo((u - 2) / 0.5); const py = Math.min(H - 200, yB + 40); cta(py); X.globalAlpha = 1; }
    return;
  }
  if (NF && !done) {   // ---- NFL live: scoreboard + clock, the field with the ball, last plays, leaders so far, line score
    const tq = Math.min(per.n - 1e-6, tg * per.n), P = NF.plays, box = {}, to = {}, lastAt = {};
    let ci = 0; for (let i = 1; i < P.length; i++) { if (P[i].t > tq) break; ci = i; }
    for (let i = 1; i <= ci; i++) for (const p of clipNflCredit(box, to, P[i])) if (p) lastAt[p.id] = P[i].t;
    const hot = new Set(Object.keys(lastAt).filter(id => (tq - lastAt[id]) / per.n * TT.game < 0.7));
    txt(tg < 0.5 ? D.label : `${D.label} · 2ND HALF`, W / 2, 205, 30, 900, '#facc15', 'center', W - 120);
    const sy = 230; nflScore(sy, true);
    txt(A, 100, sy + 70, 46, 900, '#fff'); txt(String(a), W / 2 - 110, sy + 135, 100, 900, '#fff', 'right');
    txt(Hm, W - 100, sy + 70, 46, 900, '#fff', 'right'); txt(String(h), W / 2 + 110, sy + 135, 100, 900, '#fff');
    const clk = sbClock(tq, per).split(' '); txt(clk[0], W / 2, sy + 72, 34, 900, '#e2e8f0', 'center'); txt(clk[1] || '', W / 2, sy + 118, 30, 700, '#94a3b8', 'center');
    // the field: away drives to the right (same as the page), end zones in team colors
    const fcy = 425, fx = 80, fw = W - 160, fy0 = fcy + 30, fh = 400, ppy = fw / 120, gl = fx + 10 * ppy, gr = fx + 110 * ppy, mid = fy0 + fh / 2;
    card(60, fcy, W - 120, fh + 110);
    for (let i = 0; i < 10; i++) { X.fillStyle = i % 2 ? '#166534' : '#15803d'; X.fillRect(gl + i * 10 * ppy, fy0, 10 * ppy, fh); }
    X.globalAlpha = 0.85; X.fillStyle = cA; X.fillRect(fx, fy0, 10 * ppy, fh); X.fillStyle = cH; X.fillRect(gr, fy0, 10 * ppy, fh); X.globalAlpha = 1;
    for (const [sd, x0, rot] of [['a', fx + 5 * ppy, -Math.PI / 2], ['h', gr + 5 * ppy, Math.PI / 2]]) { X.save(); X.translate(x0, mid); X.rotate(rot); txt(sd === 'a' ? A : Hm, 0, 16, 44, 900, '#fff', 'center'); X.restore(); }
    X.fillStyle = 'rgba(255,255,255,.55)'; for (let yd = 0; yd <= 100; yd += 5) X.fillRect(gl + yd * ppy - (yd % 10 ? 1 : 1.5), fy0, yd % 10 ? 2 : 3, fh);
    for (let yd = 10; yd < 100; yd += 10) { const lab = String(yd <= 50 ? yd : 100 - yd); txt(lab, gl + yd * ppy, fy0 + 46, 30, 900, 'rgba(255,255,255,.7)', 'center'); txt(lab, gl + yd * ppy, fy0 + fh - 18, 30, 900, 'rgba(255,255,255,.7)', 'center'); }
    X.strokeStyle = 'rgba(255,255,255,.8)'; X.lineWidth = 3; X.strokeRect(fx, fy0, fw, fh);
    for (const gx of [fx + 4, fx + fw - 4]) { X.fillStyle = '#facc15'; X.fillRect(gx - 3, mid - 48, 6, 96); X.fillRect(gx - 3, mid - 4, gx < W / 2 ? 18 : -18 + 6, 8); }   // goalposts
    const cur = P[ci], fX = (sd, yd) => sd === 'a' ? gl + yd * ppy : gr - yd * ppy, y0 = cur.y0 ?? 50;
    const endY = cur.kind === 'pass' ? (cur.comp ? y0 + cur.gain : y0) : cur.kind === 'run' ? y0 + cur.gain : cur.kind === 'punt' ? Math.min(100, y0 + cur.dist) : cur.kind === 'fg' || cur.kind === 'xp' ? 110 : cur.kind === 'safetyplay' ? -2 : y0;
    const nextT = P[ci + 1]?.t ?? per.n, fr = ci ? eo((tq - cur.t) / Math.max(1e-6, (nextT - cur.t) * 0.7)) : 0;
    const offSide = cur.kind === 'safetypts' ? (cur.side === 'a' ? 'h' : 'a') : cur.kind === 'toss' ? cur.recv : cur.side, oc = offSide === 'a' ? cA : cH;
    const bx = clamp(cur.kind === 'toss' || cur.kind === 'safetypts' ? fX('a', 50) : fX(cur.side, y0 + (endY - y0) * fr), fx + 34, fx + fw - 34), losX = fX(cur.side, Math.min(100, y0));
    if (['pass', 'run', 'int', 'fum', 'punt', 'downs'].includes(cur.kind)) {
      X.fillStyle = '#60a5fa'; X.fillRect(losX - 2, fy0, 4, fh);
      X.globalAlpha = 0.75; X.strokeStyle = oc; X.lineWidth = 9; X.lineCap = 'round'; X.beginPath(); X.moveTo(losX, mid); X.lineTo(bx, mid); X.stroke(); X.globalAlpha = 1; X.lineCap = 'butt'; }
    X.beginPath(); X.ellipse(bx, mid + 22, 26, 8, 0, 0, Math.PI * 2); X.fillStyle = 'rgba(0,0,0,.4)'; X.fill();
    X.beginPath(); X.ellipse(bx, mid, 30, 19, 0, 0, Math.PI * 2); X.fillStyle = '#a0522d'; X.fill(); X.strokeStyle = '#fff'; X.lineWidth = 4; X.stroke();
    X.fillStyle = '#fff'; X.fillRect(bx - 12, mid - 2, 24, 4); for (let i = -8; i <= 8; i += 8) X.fillRect(bx + i - 1.5, mid - 7, 3, 14);
    const spot = y0 >= 100 ? 'in the end zone' : y0 === 50 ? 'at midfield' : y0 < 50 ? `at own ${Math.round(y0)}` : `at opp ${Math.round(100 - y0)}`;
    txt(`${offSide === 'a' ? '▶' : '◀'} ${offSide === 'a' ? A : Hm} ball ${cur.kind === 'toss' ? '· kickoff' : spot}`, W / 2, fy0 + fh + 58, 32, 900, oc, 'center');
    if (bannerIt) { const age = (tg - bannerIt.t) * TT.game, kb = eo(age / 0.25) * (age > 1.1 ? clamp01((1.4 - age) / 0.3) : 1), bc = bannerIt.turn ? (bannerIt.side === 'a' ? cH : cA) : bannerIt.side === 'a' ? cA : cH;
      X.globalAlpha = kb; rr(200, fy0 + 70, W - 400, 100, 26); X.fillStyle = bc; X.fill(); txt(bannerIt.banner, W / 2, fy0 + 140, 58, 900, '#fff', 'center'); X.globalAlpha = 1; }
    // last plays
    const fy2 = fcy + fh + 130; card(60, fy2, W - 120, 175);
    const shown = []; for (let i = ci; i >= 1 && shown.length < 3; i--) if (NF.text[i]) shown.push(i);
    shown.forEach((i, j) => { const x = P[i], sd = x.kind === 'safetypts' ? x.side : x.side; X.globalAlpha = j ? 0.72 - j * 0.15 : 1; X.fillStyle = sd === 'a' ? cA : cH; X.fillRect(96, fy2 + 22 + j * 50, 8, 36);
      txt(NF.text[i], 122, fy2 + 50 + j * 50, j ? 27 : 31, j ? 600 : 800, '#f1f5f9', 'left', W - 240); }); X.globalAlpha = 1;
    // leaders so far
    const lead = (sd, y) => {
      const Tm = NF.T[sd], c = sd === 'a' ? cA : cH, b = id => box[id] || {};
      const qb = Tm.qb, ru = Tm.all.filter(p => b(p.id).car).sort((x, y2) => b(y2.id).ry - b(x.id).ry)[0], re = Tm.all.filter(p => b(p.id).rec).sort((x, y2) => b(y2.id).cy - b(x.id).cy)[0];
      const rows = [['PASS', qb, q => `${q.c || 0}/${q.a || 0} · ${q.py || 0} YDS${q.ptd ? ` · ${q.ptd} TD` : ''}${q.int ? ` · ${q.int} INT` : ''}`],
        ['RUSH', ru, q => `${q.car} CAR · ${q.ry} YDS${q.rtd ? ` · ${q.rtd} TD` : ''}`], ['REC', re, q => `${q.rec} REC · ${q.cy} YDS${q.ctd ? ` · ${q.ctd} TD` : ''}`]];
      const h2 = 54 + rows.length * 50 + 12; card(60, y, W - 120, h2); rr(60, y, 12, h2, 6); X.fillStyle = c; X.fill();
      txt(`${sd === 'a' ? A : Hm} · LEADERS`, 96, y + 40, 26, 900, c);
      rows.forEach(([lab, p, f], i) => { const yy = y + 54 + i * 50;
        if (p && hot.has(p.id)) { rr(72, yy + 4, W - 144, 44, 10); X.fillStyle = c + '38'; X.fill(); }
        txt(lab, 96, yy + 36, 22, 900, '#94a3b8');
        if (!p) { txt('—', 190, yy + 36, 28, 700, '#64748b'); return; }
        txt(nflName(p, 29, 800, 330), 190, yy + 36, 29, 800, '#f1f5f9', 'left', 330); txt(f(b(p.id)), W - 96, yy + 36, 28, 800, '#e2e8f0', 'right', 470); });
      return y + h2;
    };
    const yA = lead('a', fy2 + 198), yB = lead('h', yA + 18);
    // line score
    const ly = yB + 22, cols = per.n + 1, cw = (W - 300) / cols, ls = { a: new Array(per.n).fill(0), h: new Array(per.n).fill(0) };
    for (const it of last) ls[it.side][Math.min(per.n - 1, Math.floor(it.t * per.n))] += it.pts;
    card(60, ly, W - 120, 190);
    for (let k2 = 0; k2 < cols; k2++) txt(k2 < per.n ? `${per.lab}${k2 + 1}` : 'T', 240 + cw * (k2 + 0.5), ly + 46, 24, 800, '#94a3b8', 'center');
    [['a', A, cA, a], ['h', Hm, cH, h]].forEach(([sd, ab2, c, tot], r2) => { const yy = ly + 104 + r2 * 60; txt(ab2, 100, yy, 36, 900, c);
      for (let k2 = 0; k2 < per.n; k2++) txt(k2 < q ? String(ls[sd][k2]) : '·', 240 + cw * (k2 + 0.5), yy, 36, 800, k2 < q ? '#f1f5f9' : '#475569', 'center');
      txt(String(tot), 240 + cw * (per.n + 0.5), yy, 40, 900, '#fff', 'center'); });
    return;
  }
  if (!done) txt(D.label, W / 2, 230, 32, 900, '#facc15', 'center');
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
  const fy = wy + wh + 70, HL = done ? clipHighlights(D) : null;
  if (!HL) { card(60, fy, W - 120, 330); txt(done ? 'HOW IT ENDED' : 'PLAY-BY-PLAY', 100, fy + 52, 24, 800, '#94a3b8'); }
  if (!HL) last.slice(-4).reverse().forEach((it, i) => { X.globalAlpha = i ? 0.75 - i * 0.12 : 1; X.fillStyle = it.side === 'a' ? cA : cH; X.fillRect(100, fy + 84 + i * 62, 8, 42);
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
  // ---- end of the game: top performers + key moments (NBA/NFL), else the final card
  if (HL) {
    const u = t - T3, pn = HL.perf.length, ph = 112, hy = fy, hh = 78 + pn * ph;
    X.globalAlpha = eo(u / 0.4); card(60, hy, W - 120, hh); txt('⭐ TOP PERFORMERS', 100, hy + 54, 28, 900, '#facc15');
    HL.perf.forEach((pf, i) => { const kk = eo((u - 0.25 - i * 0.35) / 0.45), c = pf.sd === 'a' ? cA : cH, yy = hy + 74 + i * ph;
      X.globalAlpha = kk; X.save(); X.translate((1 - kk) * -120, 0);
      rr(84, yy, W - 168, ph - 12, 18); X.fillStyle = c + '30'; X.fill(); rr(84, yy, 12, ph - 12, 6); X.fillStyle = c; X.fill();
      txt(pf.name, 118, yy + 44, 38, 900, '#fff', 'left', pf.tag ? 520 : 760); txt(pf.sd === 'a' ? A : Hm, W - 104, yy + 44, 26, 900, c, 'right');
      if (pf.tag) txt(pf.tag, W - 190, yy + 44, 22, 900, '#facc15', 'right', 260);
      txt(pf.line, 118, yy + 86, 30, 800, '#e2e8f0', 'left', W - 260); X.restore(); });
    if (HL.mom.length) { const my = hy + hh + 20, mh = 70 + HL.mom.length * 72; X.globalAlpha = eo((u - 1.4) / 0.4); card(60, my, W - 120, Math.min(mh, H - 250 - my)); txt('🔥 KEY MOMENTS', 100, my + 50, 26, 900, '#f97316');
      HL.mom.forEach((m, i) => { const kk = eo((u - 1.7 - i * 0.35) / 0.4), c = m.sd === 'a' ? cA : cH, yy = my + 70 + i * 72; if (yy + 60 > H - 250) return; X.globalAlpha = kk;
        X.fillStyle = c; X.fillRect(100, yy + 8, 8, 50); txt(m.big, 128, yy + 32, 28, 900, c, 'left', 360); txt(m.when, W - 100, yy + 32, 22, 700, '#94a3b8', 'right');
        txt(m.text, 128, yy + 62, 24, 600, '#e2e8f0', 'left', W - 250); }); }
    X.globalAlpha = 1;
  }
  // ---- final card (on top of the finished game)
  const u = t - T3, k = eo(u / 0.6); X.globalAlpha = HL ? 0 : k;
  const y0 = fy + 380; card(60, y0, W - 120, 300);
  txt(`Model average: ${A} ${s.avgAway.toFixed(1)} – ${s.avgHome.toFixed(1)} ${Hm}`, W / 2, y0 + 70, 34, 800, '#cbd5e1', 'center', W - 180);
  txt(`${Hm} win ${pct(s.pHome, 1)}`, W / 2 - 200, y0 + 160, 50, 900, cH, 'center'); txt(`${A} win ${pct(s.pAway, 1)}`, W / 2 + 200, y0 + 160, 50, 900, cA, 'center');
  txt(`This was sim #${(D.idx + 1).toLocaleString()} of ${s.n.toLocaleString()} · the result closest to the typical score`, W / 2, y0 + 240, 24, 600, '#94a3b8', 'center', W - 180);
  if (u > 1) { const kk = eo((u - 1) / 0.5); X.globalAlpha = kk; cta(H - 236); }
  X.globalAlpha = 1;
}
// ---- 📺 16:9 landscape (owner, Nov 27 2026: X version; 1920×1080) ------------------------------------------------
// Opening drawn natively for 16:9 (team wordmarks left / right, the sim slot machine in the middle). After that the game
// plays in a vertical panel on the left (the 9:16 pages, scaled) and a broadcast panel on the right carries the team names,
// the live score, quarter + clock, the model's win % and the latest plays. Hype callouts span the full width.
const CLIP_LW = 1920, CLIP_LH = 1080;
function clipStateAt(D, t) {   // the same score / clock the vertical pages compute
  const TT = D.times || CLIP_T, T2 = TT.hook + TT.model + TT.dist, T3 = T2 + TT.game, sc = D.sc, per = sc.per;
  if (t < T2) return { phase: 'pre', a: 0, h: 0, last: [] };
  const gu = Math.max(0, Math.min(1, (t - T2) / TT.game)), tg = Math.min(1, clipWarpInv(D.warp, Math.min(1, gu * 1.03)));
  let a = 0, h = 0; const last = []; for (const it of sc.items || []) { if (it.t > tg) break; if (it.side === 'a') a += it.pts; else h += it.pts; last.push(it); }
  if (t >= T3) return { phase: 'final', a: sc.A, h: sc.H, last };
  const n = per.n, len = per.len || 12, pq = tg * n, q = Math.min(n, Math.floor(pq) + 1), left = Math.max(0, (Math.min(q, n) - pq) * len);
  return { phase: 'live', a, h, q, n, clock: `${Math.floor(left)}:${String(Math.floor((left % 1) * 60)).padStart(2, '0')}`, last };
}
function clipDrawLand(X, D, t) {
  const W = CLIP_LW, H = CLIP_LH, F = CLIP_FONT, { ev, s } = D, A = ev.awayAbbr, Hm = ev.homeAbbr, cA = D.colA, cH = D.colH;
  const TT = D.times || CLIP_T, T0 = TT.hook, clamp01 = u => Math.max(0, Math.min(1, u)), eo = u => 1 - Math.pow(1 - clamp01(u), 3);
  const txt = (str, x, y, size, weight = 700, color = '#f1f5f9', align = 'left', maxW = 0) => { let sz = size; X.font = `${weight} ${sz}px ${F}`; if (maxW) while (sz > 10 && X.measureText(str).width > maxW) { sz -= 2; X.font = `${weight} ${sz}px ${F}`; } X.fillStyle = color; X.textAlign = align; X.fillText(str, x, y); X.textAlign = 'left'; };
  const rr = (x, y, w, h, r) => { X.beginPath(); X.moveTo(x + r, y); X.arcTo(x + w, y, x + w, y + h, r); X.arcTo(x + w, y + h, x, y + h, r); X.arcTo(x, y + h, x, y, r); X.arcTo(x, y, x + w, y, r); X.closePath(); };
  const card = (x, y, w, h) => { rr(x, y, w, h, 22); X.fillStyle = 'rgba(15,23,42,.84)'; X.fill(); X.strokeStyle = 'rgba(148,163,184,.18)'; X.lineWidth = 2; X.stroke(); };
  X.setTransform(1, 0, 0, 1, 0, 0);
  const g = X.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0b1222'); g.addColorStop(1, '#05070d'); X.fillStyle = g; X.fillRect(0, 0, W, H);
  const sw = eo(t / 0.7); X.save(); X.globalAlpha = 0.2; X.fillStyle = cA; X.beginPath(); X.moveTo(0, 0); X.lineTo(W * 0.58 * sw, 0); X.lineTo(W * 0.42 * sw, H); X.lineTo(0, H); X.fill();
  X.fillStyle = cH; X.beginPath(); X.moveTo(W, 0); X.lineTo(W - W * 0.42 * sw, 0); X.lineTo(W - W * 0.58 * sw, H); X.lineTo(W, H); X.fill(); X.restore();
  if (CLIP.logo?.complete && CLIP.logo.naturalWidth) X.drawImage(CLIP.logo, 36, 28, 52, 52);
  txt('ModelCitizens', 100, 68, 30, 800); txt(`${ev.sport} · ${s.n.toLocaleString()} SIMS`, W - 36, 68, 24, 700, '#94a3b8', 'right');
  txt('Simulation by ModelCitizens · analytics, not betting advice', W / 2, H - 22, 18, 600, '#64748b', 'center');
  const N = clipNames(D), fav = s.pHome >= s.pAway ? { ab: Hm, p: s.pHome, c: cH } : { ab: A, p: s.pAway, c: cA };
  const when = ev.start ? new Date(ev.start).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  if (t < T0) {   // ---- opening: wordmarks left/right, slot machine in the middle
    clipWeather(X, D, t, W, H);
    X.globalAlpha = eo(t / 0.3); txt(when.toUpperCase(), W / 2, 130, 28, 800, '#facc15', 'center'); X.globalAlpha = 1;
    const side = (loc, nick, col, col2, cx, fromLeft, delay) => { const e = eo((t - delay) / 0.6); if (e <= 0) return; X.save(); X.globalAlpha = e; X.translate((fromLeft ? -1 : 1) * (1 - e) * 900, 0);
      X.font = `400 150px ${CLIP_DISPLAY}`; let sz = 150; while (sz > 60 && X.measureText(nick).width > 560) { sz -= 6; X.font = `400 ${sz}px ${CLIP_DISPLAY}`; }
      txt(String(loc || '').toUpperCase(), cx, 400 - sz - 22, 30, 800, '#cbd5e1', 'center', 560); clipWord(X, nick, cx, 400, sz, 560, col, col2, 0.1);
      const p = fromLeft ? s.pAway : s.pHome, k2 = eo((t - 2.4) / 0.4); X.globalAlpha = e * k2; X.font = `400 96px ${CLIP_DISPLAY}`; X.textAlign = 'center'; X.lineWidth = 8; X.strokeStyle = '#05070d'; X.lineJoin = 'round';
      X.strokeText(`${Math.round(p * 100)}%`, cx, 560); X.fillStyle = col; X.fillText(`${Math.round(p * 100)}%`, cx, 560); X.textAlign = 'left'; txt('TO WIN', cx, 600, 22, 900, '#94a3b8', 'center'); X.restore(); };
    side(N.la, N.na, cA, D.colA2 || '#fff', 330, true, 0.05); side(N.lh, N.nh, cH, D.colH2 || '#fff', W - 330, false, 0.25);
    // the machine (same reels as the vertical slot opening)
    const M = clipModeScore(D), stop = [1.7, 2.05], fx = W / 2 - 300, fy = 250, fw = 600, fh = 400;
    const simNo = Math.min(s.n, Math.round(s.n * Math.min(1, t / stop[1]))); txt(`SIM #${simNo.toLocaleString()}`, W / 2, 225, 40, 900, '#facc15', 'center');
    rr(fx, fy, fw, fh, 32); X.fillStyle = '#0b1220'; X.fill(); X.lineWidth = 8; const gr = X.createLinearGradient(fx, 0, fx + fw, 0); gr.addColorStop(0, cA); gr.addColorStop(1, cH); X.strokeStyle = gr; X.stroke();
    const reel = (cx, col, stopAt, final, arr, ab) => { X.save(); rr(cx - 135, fy + 26, 270, fh - 52, 20); X.clip(); X.fillStyle = '#111827'; X.fillRect(cx - 135, fy + 26, 270, fh - 52);
      const rowH = 130, mid = fy + fh / 2 + 46; X.textAlign = 'center';
      if (t < stopAt) { const off = (t * 2200) % rowH; X.globalAlpha = 0.55; X.font = `400 108px ${CLIP_DISPLAY}`; X.fillStyle = col; for (let j = -2; j <= 3; j++) { const i = (Math.floor(t * 2200 / rowH) * 13 + j * 7919) % s.n; X.fillText(String(arr[(i + s.n) % s.n]), cx, mid + j * rowH + off - rowH); } X.globalAlpha = 1; }
      else { const e = easeBack((t - stopAt) / 0.25); X.font = `400 150px ${CLIP_DISPLAY}`; X.lineWidth = 10; X.strokeStyle = '#05070d'; X.strokeText(String(final), cx, mid - 30 * (1 - e)); X.fillStyle = col; X.fillText(String(final), cx, mid - 30 * (1 - e)); }
      X.textAlign = 'left'; X.restore(); rr(cx - 50, fy + fh - 20, 100, 40, 20); X.fillStyle = col; X.fill(); txt(ab, cx, fy + fh + 10, 24, 900, inkOn(col), 'center'); };
    reel(W / 2 - 145, cA, stop[0], M.a, s.simA, A); reel(W / 2 + 145, cH, stop[1], M.h, s.simH, Hm);
    if (t >= stop[1]) { const k = eo((t - stop[1]) / 0.35); X.globalAlpha = k; txt('MOST LIKELY FINAL', W / 2, 720, 40, 900, '#f8fafc', 'center');
      const k2 = eo((t - stop[1] - 0.45) / 0.35); X.globalAlpha = k2; rr(W / 2 - 330, 750, 660, 80, 40); X.fillStyle = fav.c; X.fill();
      txt(`${fav.ab} WINS ${Math.round(fav.p * 100)}% OF ${s.n.toLocaleString()} SIMS`, W / 2, 803, 34, 900, inkOn(fav.c), 'center', 620); X.globalAlpha = 1; }
    const vk = eo((t - 2.9) / 0.45); if ((D.venue || D.wx) && vk > 0) { X.globalAlpha = vk; card(W / 2 - 520, 880, 1040, 110);
      txt(`📍 ${D.venue || 'Venue TBA'}`, W / 2, 925, 28, 800, '#e2e8f0', 'center', 980);
      if (D.wx) { const icon = D.wx.indoor ? '🏟️' : D.wx.thunder ? '⛈️' : D.wx.snow ? '❄️' : D.wx.rain ? '🌧️' : D.wx.windy ? '🌬️' : D.wx.cold ? '🥶' : '⛅'; txt(`${icon} ${D.wx.text}${D.wx.inPlay ? '  ·  WEATHER GAME' : ''}`, W / 2, 970, 26, 800, D.wx.inPlay ? '#fbbf24' : '#94a3b8', 'center', 980); } X.globalAlpha = 1; }
    const [sx2, sy2] = shakeAt(t, [stop[1]], 14); void sx2; void sy2; flashAt(X, t, [stop[1]], W, H, '250,204,21');
    return;
  }
  // ---- after the opening: vertical pages on the left, broadcast panel on the right
  const off = CLIP.off || (CLIP.off = document.createElement('canvas')); if (off.width !== CLIP_W) { off.width = CLIP_W; off.height = CLIP_H; }
  const OX = off.getContext('2d'); OX.setTransform(1, 0, 0, 1, 0, 0); clipDraw(OX, D, t);
  const ph = 940, pw = ph * CLIP_W / CLIP_H, px = 70, py = 100;
  X.save(); rr(px, py, pw, ph, 26); X.clip(); X.drawImage(off, px, py, pw, ph); X.restore();
  X.lineWidth = 4; const gp = X.createLinearGradient(0, py, 0, py + ph); gp.addColorStop(0, cA); gp.addColorStop(1, cH); X.strokeStyle = gp; rr(px, py, pw, ph, 26); X.stroke();
  const st = clipStateAt(D, t), rx = px + pw + 60, rw = W - rx - 70;
  // scoreboard
  card(rx, 110, rw, 300);
  const half = rw / 2, colX = [rx + half / 2, rx + half + half / 2];
  [[N.la, N.na, cA, D.colA2, 0, st.a], [N.lh, N.nh, cH, D.colH2, 1, st.h]].forEach(([loc, nick, col, col2, i, sc2]) => {
    txt(String(loc || '').toUpperCase(), colX[i], 150, 22, 800, '#cbd5e1', 'center', half - 40); clipWord(X, nick, colX[i], 255, 90, half - 60, col, col2 || '#fff', 0.08);
    X.font = `400 120px ${CLIP_DISPLAY}`; X.textAlign = 'center'; X.lineWidth = 8; X.strokeStyle = '#05070d'; X.lineJoin = 'round'; X.strokeText(String(sc2), colX[i], 385); X.fillStyle = col; X.fillText(String(sc2), colX[i], 385); X.textAlign = 'left'; });
  txt('@', rx + half, 230, 34, 900, '#64748b', 'center');
  const status = st.phase === 'pre' ? 'PREGAME · WHAT THE MODEL SAYS' : st.phase === 'final' ? 'FINAL' : `${st.q > (SB_PERIODS(ev.sport).n) ? 'OT' : (SB_PERIODS(ev.sport).n === 2 ? `H${st.q}` : `Q${st.q}`)} · ${st.clock}`;
  rr(rx + half - 190, 392, 380, 44, 22); X.fillStyle = st.phase === 'live' ? '#dc2626' : '#334155'; X.fill(); txt(status, rx + half, 423, 24, 900, '#fff', 'center', 360);
  // model card
  card(rx, 460, rw, 170); txt(`MODEL · ${s.n.toLocaleString()} SIMULATIONS`, rx + 30, 505, 22, 900, '#facc15');
  const bw = rw - 60; rr(rx + 30, 525, bw, 40, 20); X.fillStyle = '#111827'; X.fill(); X.save(); rr(rx + 30, 525, bw, 40, 20); X.clip(); X.fillStyle = cA; X.fillRect(rx + 30, 525, bw * s.pAway, 40); X.fillStyle = cH; X.fillRect(rx + 30 + bw * s.pAway, 525, bw * (1 - s.pAway), 40); X.restore();
  txt(`${A} ${Math.round(s.pAway * 100)}%`, rx + 46, 554, 24, 900, inkOn(cA)); txt(`${Math.round(s.pHome * 100)}% ${Hm}`, rx + 30 + bw - 16, 554, 24, 900, inkOn(cH), 'right');
  const M = clipModeScore(D); txt(`Most likely final ${A} ${M.a} – ${M.h} ${Hm} · model average ${s.avgAway.toFixed(1)} – ${s.avgHome.toFixed(1)}`, rx + 30, 605, 22, 700, '#cbd5e1', 'left', rw - 60);
  // latest plays
  card(rx, 654, rw, 330); txt(st.phase === 'pre' ? 'TONIGHT' : 'LATEST PLAYS', rx + 30, 700, 22, 900, '#94a3b8');
  if (st.phase === 'pre') { const lines = [D.venue ? `📍 ${D.venue}` : '', D.wx ? `${D.wx.indoor ? '🏟️' : '🌤️'} ${D.wx.text}` : '', `${fav.ab} favored: ${Math.round(fav.p * 100)}% to win`].filter(Boolean);
    lines.forEach((l, i) => txt(l, rx + 30, 750 + i * 54, 30, 700, '#e2e8f0', 'left', rw - 60)); }
  else st.last.slice(-4).reverse().forEach((it, i) => { const c = it.side === 'a' ? cA : cH, y = 740 + i * 60; X.globalAlpha = i ? 0.8 : 1;
    rr(rx + 30, y, 10, 42, 5); X.fillStyle = c; X.fill(); txt(it.text || `${it.side === 'a' ? A : Hm} +${it.pts}`, rx + 56, y + 32, i ? 26 : 30, i ? 600 : 800, '#f1f5f9', 'left', rw - 90); X.globalAlpha = 1; });
}
const clipTotal = D => { const T = D?.times || CLIP_T; return T.hook + T.model + T.dist + T.game + T.final + (T.box || 0); };
function clipMime() {
  const c = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return typeof MediaRecorder !== 'undefined' ? c.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || '' : '';
}
function clipOpen() {
  if (document.body.classList.contains('cust')) return;   // owner, Dec 12 2026: video export is for admin keys only (`.dev-only` hides the button)
  const ev = sbEvent(), s = SB.sim; if (!ev || !s || CLIP.busy) return;
  if (!CLIP.logo) { CLIP.logo = new Image(); CLIP.logo.src = 'img/logo-192.png'; }
  const D = clipData(ev, s), total = clipTotal(D), mime = clipMime(), LAND = (STORE.clipFmt || 'x') === 'x';
  const box = document.createElement('div'); box.className = 'clip-modal'; box.id = 'clipModal';
  box.innerHTML = `<div class="clip-in"><div class="clip-hd"><b>Export clip</b><span class="xs muted">${esc(ev.awayAbbr)} @ ${esc(ev.homeAbbr)} · ${Math.round(total)} s · ${LAND ? '1920×1080 (X)' : '1080×1920'}</span><button type="button" class="sgp-x" id="clipClose" aria-label="Close">✕</button></div>
    <canvas id="clipCv" width="${LAND ? CLIP_LW : CLIP_W}" height="${LAND ? CLIP_LH : CLIP_H}" class="${LAND ? 'land' : ''}"></canvas>
    <div class="clip-bar"><i id="clipProg"></i></div>
    <div class="clip-act"><label class="xs muted">Format <select id="clipFmt" class="xs"><option value="x"${LAND ? ' selected' : ''}>16:9 for X</option><option value="v"${LAND ? '' : ' selected'}>9:16 vertical</option></select></label><label class="xs muted"${LAND ? ' hidden' : ''}>Opening <select id="clipHook" class="xs">${Object.entries(CLIP_HOOK_NAMES).map(([k, v]) => `<option value="${k}"${(STORE.clipHook || 'slot') === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label><button type="button" class="btn-soft xs" id="clipPlay">▶ Preview</button><button type="button" class="btn-go xs" id="clipRec" ${mime ? '' : 'disabled'}>Record video</button><span class="xs muted" id="clipMsg">${mime ? `Recording plays the clip once in real time (${Math.round(total)} s). Keep this tab open.` : "This browser can't record video. Try Chrome, Edge or Safari."}</span></div>
    <div class="clip-out" id="clipOut"></div></div>`;
  document.body.appendChild(box);
  const cv = box.querySelector('#clipCv'), X = cv.getContext('2d');
  const paint = t => { if (LAND) { clipDrawLand(X, D, t); clipHypeDraw(X, D, t, CLIP_LW, CLIP_LH, 560); } else { clipDraw(X, D, t); clipHypeDraw(X, D, t); } const pr = box.querySelector('#clipProg'); if (pr) pr.style.width = `${Math.min(100, t / total * 100).toFixed(1)}%`; };
  const stop = () => { cancelAnimationFrame(CLIP.raf); CLIP.raf = 0; };
  const play = onEnd => { stop(); const t0 = performance.now(); const step = () => { const t = (performance.now() - t0) / 1000; paint(Math.min(t, total)); if (t < total) CLIP.raf = requestAnimationFrame(step); else { CLIP.raf = 0; onEnd?.(); } }; step(); };
  (document.fonts?.ready || Promise.resolve()).then(() => paint(1.8));
  CLIP.logo.onload = () => { if (!CLIP.raf) paint(1.8); };
  CLIP.redraw = () => { if (!CLIP.raf) paint(1.8); };
  box.querySelector('#clipFmt')?.addEventListener('change', e => { STORE.clipFmt = e.target.value; save(); close(); clipOpen(); });
  box.querySelector('#clipHook')?.addEventListener('change', e => { STORE.clipHook = e.target.value; save(); if (!CLIP.raf) paint(1.8); });   // the intro font finished loading: refresh the still preview
  clipFonts();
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
        box.querySelector('#clipOut').innerHTML = `<a class="btn-go xs" href="${url}" download="${esc(name)}">⬇ Download ${ext.toUpperCase()} (${(blob.size / 1048576).toFixed(1)} MB)</a>${canShare ? '<button type="button" class="btn-soft xs" id="clipShare">Share</button>' : ''}`;
        msg.textContent = ext === 'webm' ? 'Done (WebM). X only takes MP4/MOV: record in Safari or a newer Chrome (they record MP4), or convert the file before posting.' : 'Done.';
        box.querySelector('#clipShare')?.addEventListener('click', () => navigator.share({ files: [file], title: `${ev.awayAbbr} @ ${ev.homeAbbr}: ${s.n.toLocaleString()} sims` }).catch(() => {}));
      };
      paint(0); rec.start(500); play(() => setTimeout(() => { try { rec.stop(); } catch {} }, 300));
    }
  });
}
