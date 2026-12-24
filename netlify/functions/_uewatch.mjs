// 🛰️ UnderEdge without a screen open (owner, Dec 21 2026). One check, run every minute by ue-watch.mjs:
//   1. Scores and clocks from ESPN (free), only for leagues with a game on or about to start.
//   2. Gate: score + clock + pre-game total predict the live total within WATCH.tol points about 98% of the time (507 logged
//      checkpoints, Dec 19-21), so a line is paid for only when some total in that range would be a TAKE NOW.
//   3. For those leagues: one live totals pull (~1 credit), shared with open screens through the same cache as /api/odds.
//   4. The page's own rules (_ue_rules.mjs, copied from index.html) decide. The model still never uses lines for its projection.
// Modes (Blobs ue/watch/mode, admin card in Model Report): 'off' · 'silent' (default: only its own log, ue/watch/log) ·
// 'live' (also the real record, phone alerts and Discord; an open screen and the watcher never send the same play twice).
import { UE, useState, UE_ODDS_KEY, SHARP_SET, UE_LN_SPORT, ueBoard, ueClock, ueEval, ueFindEv, ueTotals, ueLogRow, ueShadowRow, ueAlertItem, ueKalMatch, ueProf, UE_CFG, OE_LG, ueCheckCp, ueCheckRow } from './_ue_rules.mjs';
import { logUsage, etDayOf } from './_shared.mjs';
import { store, getJSON, keys, sendAlerts } from './_alerts.mjs';
export const WATCH = { tol: 6, tolNear: 4, nearMs: 3 * 60e3, noLineMs: 5 * 60e3, shareMs: 15e3, coldMs: 30 * 60e3, preMs: 3 * 60e3, dayCap: +(process.env.UE_WATCH_DAY_CAP || 900), floor: 5000,
  oeCap: 150, oeLead: [5, 15], oeLate: 1.5 };   // OverEdge log: credits a day of its own pulls · leads worth a pull · minutes after 10:00 / 4:00 left a game may still be logged
const LEAGUES = { NBA: ['nba', ''], NCAA: ['mens-college-basketball', '&groups=50'], WNCAA: ['womens-college-basketball', '&groups=50'] };
const STEPS = [60, 62.5, 65, 70, 75, 80];   // UE_PUSH_MIN on the page: phones can ask for a minimum %
export const MODES = ['off', 'silent', 'live'];
export const getMode = async st => { const m = await getJSON(st, 'ue/watch/mode', null); return MODES.includes(m?.mode) ? m.mode : 'silent'; };
const espn = async (path, ms = 9000) => { const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/${path}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`ESPN ${r.status}`); return r.json(); };
// the live total we'd expect from the score alone: fitted on the 507 checkpoints (live − pre vs points ahead of the league's scoring curve)
const FIT = { NBA: [0.965, -0.055, 1.08], NCAA: [1.23, -0.266, 2], WNCAA: [1.222, -0.274, -1.1] };
export function guessLine(g) {
  const { el } = ueClock(g.lg, g.period, g.clock, g.state), x = Math.min(1, el / UE_CFG[g.lg].min), a = (g.as || 0) + (g.hs || 0) - g.pre * ueProf(g.lg, x), b = FIT[g.lg];
  return g.pre + b[0] * a + b[1] * a * x + b[2];
}
const evalAt = (g, line, under = -110, opt) => { const G = { ...g, liveAuto: { line, under, t: Date.now() } }; UE.fresh[g.id] = { at: Date.now(), line }; return ueEval(G, opt); };
// could any total near the expected one be a TAKE NOW?
export function gated(g, last, now, opt) {
  if (g.state !== 'in' || g.pre == null) return false;
  const q = guessLine(g), near = last && now - last.t < WATCH.nearMs, mid = near ? q + last.off : q, tol = near ? WATCH.tolNear : WATCH.tol;
  for (let L = Math.floor(mid - tol) + 0.5; L <= mid + tol; L++) if (evalAt(g, L, -110, opt).status === 'TAKE') return true;
  return false;
}
async function preTotals(st, games, S, now) {
  const need = games.filter(g => g.state === 'in' && g.pre == null && now - (S.preTry[g.id] || 0) > 10 * 60e3); if (!need.length) return;
  const mem = {}, get = (k, fb) => mem[k] ||= getJSON(st, k, fb), set = (g, v) => { if (v >= 60 && v <= 400) g.pre = S.pre[g.id] = v; };
  for (const g of need) {
    S.preTry[g.id] = now; const day = etDayOf(g.start), tip = Date.parse(g.start);
    set(g, +(await get(`ue/pre2/${day}`, {}))[g.id]); if (g.pre != null) continue;
    const snaps = await get(`lines/${UE_LN_SPORT[g.lg]}/${day}`, []);
    for (let i = snaps.length - 1; i >= 0 && g.pre == null; i--) if (snaps[i].t < tip) { const ev = ueFindEv(snaps[i].list, g, tip), T = ev && ueTotals(ev); if (T) set(g, T.line); }
    if (g.pre != null || g.lg === 'NBA') continue;
    const k = Object.values(await get(`kal/${g.lg}/${day}`, {})).find(x => ueKalMatch(g, x)), r = k?.r?.filter(([t]) => t < tip).pop(); if (r) set(g, r[1]);
  }
  const q = need.filter(g => g.pre == null).slice(0, 12);
  await Promise.all(q.map(async g => { try { const d = await espn(`${LEAGUES[g.lg][0]}/summary?event=${g.id.split(':')[1]}`, 6000), v = (d.pickcenter || []).map(x => +x.overUnder).filter(x => x > 50).sort((a, b) => a - b); if (v.length) set(g, v[Math.floor((v.length - 1) / 2)]); } catch {} }));
}
const cacheKey = async (path, params) => { const pub = Object.entries(params).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('&');
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${path}?${pub}`)); return 'oddscache/' + [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); };   // same key as odds.mjs
async function pullTotals(st, lg, S) {
  const path = `${UE_ODDS_KEY[lg]}/odds`, params = { bookmakers: SHARP_SET, markets: 'totals', oddsFormat: 'american' }, ck = await cacheKey(path, params);
  const hit = await getJSON(st, ck, null); if (hit?.body && Date.now() - hit.t < WATCH.shareMs) return { list: JSON.parse(hit.body), t: hit.t, paid: 0 };   // an open screen just pulled it
  if (S.credits >= WATCH.dayCap) throw new Error(`daily limit of ${WATCH.dayCap} credits reached`);
  if (S.rem != null && S.rem < WATCH.floor && Date.now() - (S.remAt || 0) < 6 * 3600e3) throw new Error(`under ${WATCH.floor} odds credits left`);
  const key = process.env.ODDS_API_KEY; if (!key) throw new Error('ODDS_API_KEY is not set');
  const r = await fetch(`https://api.the-odds-api.com/v4/sports/${path}?${new URLSearchParams({ ...params, apiKey: key })}`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`Odds API ${r.status}`);
  const body = await r.text(), rem = r.headers.get('x-requests-remaining') || '', cost = +(r.headers.get('x-requests-last') || 1);
  S.credits += cost; if (rem) { S.rem = +rem; S.remAt = Date.now(); }
  await Promise.all([st.setJSON(ck, { t: Date.now(), body, rem }).catch(() => {}), logUsage(path, cost, 'ue-watch')]);
  return { list: JSON.parse(body), t: Date.now(), paid: cost };
}
// the page's merge rule: the earliest signal of a game stays
async function toRecord(st, rows) {
  const cur = await getJSON(st, 'ue/log', {}); let n = 0;
  for (const r of rows) { const o = cur[r.id]; if (!o || r.at < o.at) { cur[r.id] = { ...o, ...r, y: o?.y ?? r.y, ...(o?.fin != null ? { fin: o.fin, y: o.fin < r.line ? 1 : o.fin > r.line ? 0 : null } : {}) }; n++; } else if (o.y == null && !o.push && r.fin != null) { o.fin = r.fin; o.y = r.fin < o.line ? 1 : r.fin > o.line ? 0 : null; if (r.fin === o.line) o.push = true; n++; } }
  if (n) await st.setJSON('ue/log', cur);
}
// 📈 OverEdge log with no screen open (owner, Dec 24 2026): college games at 10:00 and 4:00 left, with the page's own row, graded at the final.
// Its own blob (ue/watch/check, merged by /api/data/uecheck), so it never races a screen's save. Pays for a line only when a lead is near v3's
// range; other games at a mark that minute come from the same pull. Runs last, on copies, and never alerts or writes anything UnderEdge uses.
async function overLog(st, S, games, live, boards, day, now) {
  S.oe ||= {}; S.oeOpen ||= {}; S.oeNo ||= {}; if (S.oeDay !== day) { S.oeDay = day; S.oeCr = 0; S.oeErr = ''; S.oeNo = {}; }
  const mark = g => { if (!OE_LG.includes(g.lg) || g.pre == null) return null; const c = ueCheckCp(UE_CFG[g.lg], ueClock(g.lg, g.period, g.clock, g.state).el);
    return c && c[0] !== 'ht' && c[1] <= WATCH.oeLate && !S.oe[`${g.id}|${c[0]}`] ? c[0] : null; };
  const due = live.filter(mark), rows = [];
  for (const lg of new Set(due.map(g => g.lg))) {
    const mine = due.filter(g => g.lg === lg), worth = mine.some(g => { const m = Math.abs((g.hs || 0) - (g.as || 0)); return m >= WATCH.oeLead[0] && m <= WATCH.oeLead[1] && !(S.oeNo[g.id] >= 2); });
    let list = boards[lg];
    if (!list && worth && S.oeCr < WATCH.oeCap && S.credits < WATCH.dayCap - 2 * WATCH.oeCap) { const p = await pullTotals(st, lg, S); if (p.paid) { S.pulls++; S.oeCr += p.paid; } list = p.list; }   // always leaves UnderEdge 300 credits of the day
    if (!list) continue;
    for (const g0 of mine) { const g = { ...g0 }, ev = ueFindEv(list, g), T = ev && ueTotals(ev); if (!T) { S.oeNo[g.id] = (S.oeNo[g.id] || 0) + 1; continue; }
      g.liveAuto = T; const cp = mark(g0), e = ueEval(g); if (!Number.isFinite(e.pRaw)) continue; rows.push({ ...ueCheckRow(e, UE_CFG[lg], cp, now), w: 1 }); }
  }
  const done = games.filter(g => g.state === 'post' && S.oeOpen[g.id] && (g.as || 0) + (g.hs || 0) > 0); if (!rows.length && !done.length) return 0;
  const ck = await getJSON(st, 'ue/watch/check', {}); for (const r of rows) ck[r.id] ||= r;
  for (const g of done) { const fin = g.as + g.hs; for (const cp of ['10', '4']) { const x = ck[`${g.id}|${cp}`]; if (x && x.y == null && !x.push) { x.fin = fin; x.y = fin > x.line ? 1 : fin < x.line ? 0 : null; if (fin === x.line) x.push = true; } } }
  await st.setJSON('ue/watch/check', Object.fromEntries(Object.values(ck).filter(r => now - r.at < 60 * 864e5).map(r => [r.id, r]))); for (const g of done) delete S.oeOpen[g.id];
  for (const r of rows) { S.oe[r.id] = 1; S.oeOpen[r.id.split('|')[0]] = 1; }   // only once they're really saved
  return rows.length;
}
export async function runWatch(now = Date.now()) {
  const st = await store(), mode = await getMode(st); if (mode === 'off') return 'off';
  const S = await getJSON(st, 'ue/watch/state', {}), day = etDayOf(now);
  if (now - (S.at || 0) < 40e3) return 'already ran';            // a schedule can fire twice
  S.lg ||= {}; S.pre ||= {}; S.preTry ||= {}; S.last ||= {}; S.noLine ||= {}; S.steps ||= {}; S.since ||= now;
  if (S.day !== day) { S.day = day; S.credits = 0; S.checks = 0; S.pulls = 0; S.fails = 0; }
  const due = Object.keys(LEAGUES).filter(lg => (S.lg[lg]?.next || 0) <= now); if (!due.length) return 'idle';
  const t0 = Date.now(), logMap = await getJSON(st, 'ue/watch/log', {}), log = Object.values(logMap), errs = [];
  // halftime blowouts already seen by a screen or by this job: ueEval skips them for the rest of the game
  const [shS, shW] = await Promise.all([getJSON(st, 'ue/shadow', {}), getJSON(st, 'ue/watch/shadow', {})]), shadow = [...Object.values(shS), ...Object.values(shW)].filter(r => now - r.at < 2 * 864e5); let shNew = false; S.htTry ||= {};
  useState({ lines: {}, log, shadow });
  const etH = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(now) % 24, days = [day]; if (etH < 5) days.push(etDayOf(now - 864e5));
  const games = []; let ok = 0;
  await Promise.all(due.map(async lg => {
    try {
      const [p, grp] = LEAGUES[lg], B = await Promise.all(days.map(d => espn(`${p}/scoreboard?dates=${d.replace(/-/g, '')}&limit=400${grp}`))), G = ueBoard(B, lg); games.push(...G); ok++;
      const hot = G.some(g => g.state === 'in'), tips = G.filter(g => g.state === 'pre').map(g => Date.parse(g.start)).filter(t => t > now - 45 * 60e3);
      S.lg[lg] = { n: G.length, live: G.filter(g => g.state === 'in').length, next: hot ? now : Math.min(now + WATCH.coldMs, ...tips.map(t => Math.max(now, t - WATCH.preMs))) };
    } catch (e) { errs.push(`${lg} scores: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`); S.lg[lg] = { ...S.lg[lg], next: now }; }
  }));
  for (const g of games) { if (g.pre != null && g.state === 'pre') S.pre[g.id] = g.pre; g.pre = S.pre[g.id] ?? g.pre; }
  await preTotals(st, games, S, now);
  // results
  const changed = []; for (const g of games) if (g.state === 'post') { const x = logMap[g.id], fin = (g.as || 0) + (g.hs || 0); if (x && x.y == null && !x.push && fin > 0) { x.fin = fin; x.y = fin < x.line ? 1 : fin > x.line ? 0 : null; if (fin === x.line) x.push = true; changed.push(x); } }
  const live = games.filter(g => g.state === 'in'), want = new Set(), alerts = [];
  for (const g of live) if (!logMap[g.id] && now - (S.noLine[g.id] || 0) > WATCH.noLineMs && gated(g, S.last[g.id], now)) want.add(g.lg);
  // college halftime: is this blowout already a bet? looked at every 5 min at most, kept apart, never alerted
  const atHalf = g => { const C = UE_CFG[g.lg]; if (g.lg === 'NBA' || g.pre == null || logMap[g.id] || shadow.some(x => x.id === g.id)) return false; const e = ueEval(g); return !!e.blowWait && e.el < C.blowMinEl; };
  for (const g of live) if (atHalf(g) && now - (S.noLine[g.id] || 0) > WATCH.noLineMs && now - (S.htTry[g.id] || 0) >= 5 * 60e3 && gated(g, null, now, { noWait: true })) { S.htTry[g.id] = now; want.add(g.lg); }
  const boards = {};   // the pulls of this run, reused by the OverEdge log after everything UnderEdge is saved
  for (const lg of want) {
    try {
      const { list, paid } = await pullTotals(st, lg, S); if (paid) S.pulls++; boards[lg] = list;
      for (const g of live.filter(x => x.lg === lg)) {
        const ev = ueFindEv(list, g), T = ev && ueTotals(ev); if (!T) { S.noLine[g.id] = now; continue; } delete S.noLine[g.id];
        if (g.pre != null) S.last[g.id] = { t: now, off: T.line - guessLine(g) };
        g.liveAuto = T; UE.fresh[g.id] = { at: Date.now(), line: T.line };
        const e = ueEval(g); if (e.status !== 'TAKE' && atHalf(g)) { const s0 = ueEval(g, { noWait: true }); if (s0.status === 'TAKE') { const r = { ...ueShadowRow(s0, Date.now()), w: 1 }; shW[g.id] = r; shadow.push(r); shNew = true; } }
        if (e.status !== 'TAKE') continue;
        const step = STEPS.filter(v => e.p * 100 >= v).pop() || 0;
        if (!logMap[g.id]) { const r = ueLogRow(e, Date.now()); r.w = 1; logMap[g.id] = r; log.push(r); changed.push(r); S.steps[g.id] = step; alerts.push(ueAlertItem(e)); }
        else if (step > (S.steps[g.id] ?? 0)) { S.steps[g.id] = step; alerts.push(ueAlertItem(e, step)); }   // climbed past a phone's minimum %
      }
    } catch (e) { errs.push(`${UE_CFG[lg].label} lines: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`); }
  }
  for (const g of games) if (g.state === 'post') { const x = shW[g.id], fin = (g.as || 0) + (g.hs || 0); if (x && x.y == null && !x.push && fin > 0) { x.fin = fin; x.y = fin < x.line ? 1 : fin > x.line ? 0 : null; if (fin === x.line) x.push = true; shNew = true; } }
  if (changed.length) await st.setJSON('ue/watch/log', Object.fromEntries(Object.values(logMap).filter(r => now - r.at < 60 * 864e5).map(r => [r.id, r])));
  if (mode === 'live') {
    if (changed.length) await toRecord(st, changed.filter(r => r.at >= (S.liveAt || now)).map(({ w, ...r }) => r)).catch(e => errs.push(`record: ${e.message}`));
    if (alerts.length) try { await keys(st); await sendAlerts(st, alerts); } catch (e) { errs.push(`alerts: ${e.message}`); }
    S.liveAt ||= now;
  } else S.liveAt = null;
  // keep only games still on a board (leagues that failed or weren't due keep theirs)
  const on = new Set(games.map(g => g.id)), seen = new Set(due.filter(lg => !errs.some(e => e.startsWith(lg + ' scores'))));
  for (const o of [S.pre, S.preTry, S.last, S.noLine, S.steps, S.htTry]) for (const id of Object.keys(o)) if (seen.has(id.split(':')[0]) && !on.has(id)) delete o[id];
  for (const k of Object.keys(S.oe || {})) if (seen.has(k.split(':')[0]) && !on.has(k.split('|')[0])) delete S.oe[k];
  if (shNew) await st.setJSON('ue/watch/shadow', Object.fromEntries(Object.values(shW).filter(r => now - r.at < 60 * 864e5).map(r => [r.id, r]))).catch(e => errs.push(`halftime list: ${e.message}`));
  Object.assign(S, { at: now, ms: Date.now() - t0, live: live.length, noPre: live.filter(g => g.pre == null).length, err: errs.join(' · ').slice(0, 300), checks: S.checks + 1, fails: S.fails + (ok < due.length ? 1 : 0) }); if (ok) S.okAt = now;
  await st.setJSON('ue/watch/state', S);
  // everything UnderEdge is saved and sent by now, its memory included: an error or a freeze in here can't touch it
  const was = JSON.stringify([S.oe, S.oeOpen, S.oeNo, S.oeCr, S.oeDay, S.oeErr]); let over = 0;
  try { over = await overLog(st, S, games, live, boards, day, now); } catch (e) { S.oeErr = `${e.message}`.slice(0, 200); }
  if (JSON.stringify([S.oe, S.oeOpen, S.oeNo, S.oeCr, S.oeDay, S.oeErr]) !== was) await st.setJSON('ue/watch/state', S);
  return `${mode}: ${live.length} live, pulled ${[...want].join(',') || 'nothing'}, ${changed.length} changed${over ? `, ${over} OverEdge rows` : ''}${errs.length ? ', ' + S.err : ''}`;
}
