// 🏠 Public homepage data (owner, Dec 8 2026: "a better homepage for new viewers"). No sign-in: this is what visitors who
// aren't members see above the sign-up. Results only (games that are over), plus ONE free pick from today (owner's choice).
//   GET /api/public/home   { at, week, yesterday, cashes, teaser, ue, report, discord }
// Built from the server's graded prediction log (Blobs preds/<day>, written by the app), the UnderEdge log (ue/log) and,
// when DISCORD_BOT_TOKEN is set, the last 7 days of posts in the recap channel (DISCORD_RECAP_CHANNEL, default the owner's
// #daily-recap). The whole answer is cached 20 min in Blobs (public/home), so visitors never hit the log directly.
// Picks use the same rule as the Daily Recap's 📣 Model plays card (RP_RULE / RP_CARD in index.html): chosen only from
// what was logged before each game, never from results. Never calls The Odds API.
import { store, getJSON, json, sameSite } from './_shared.mjs';

const TTL = 20 * 60e3;
const DISCORD_CHANNEL = process.env.DISCORD_RECAP_CHANNEL || '1566672088549560501';
// public invite for the "Join the Discord" buttons (not a secret); DISCORD_INVITE in Netlify overrides it
const DISCORD_INVITE = process.env.DISCORD_INVITE || 'https://discord.gg/P65cUJyX5';
const RP_CARD = { sp: 3, ml: 3, prop: 4 };
const RP_RULE = { sp: { eLo: .03, eHi: .10, minPrice: -200 }, ml: { eLo: .03, eHi: 1, minPrice: -250 }, prop: { eLo: .03, eHi: .12, pLo: .58, pHi: .70 } };
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);
const amImp = o => o == null ? null : o < 0 ? -o / (-o + 100) : 100 / (o + 100);
const signed = x => (x > 0 ? '+' : '') + x;
const cleanLab = l => String(l || '').replace(/^(NBA|NFL|NHL|CFB|CBB) /, '');

// one record → a card candidate (or null), same rule as recapPlays in index.html; graded or not
function candidate(r) {
  if (r.kind === 'ou') {
    const over = r.p >= 0.5, ps = over ? r.p : 1 - r.p, price = over ? r.oA : r.oB; if (!price) return null;
    const fair = r.pm != null ? (over ? r.pm : 1 - r.pm) : amImp(price), e = ps - fair, R = RP_RULE.prop;
    if (ps < R.pLo || ps > R.pHi || e < R.eLo || e > R.eHi) return null;
    const a = Number(r.act);
    return { type: 'prop', eid: r.eid, sport: r.sport, who: r.player, team: r.team, game: r.game, start: r.start, pick: `${over ? 'Over' : 'Under'} ${r.line} ${cleanLab(r.lab)}`, p: ps, e, price,
      proj: r.mu ?? null, hit: r.y === 0 || r.y === 1 ? (over ? r.y : 1 - r.y) === 1 : null,
      result: Number.isFinite(a) ? `${a} ${cleanLab(r.lab)}` : null, by: Number.isFinite(a) ? +Math.abs(a - r.line).toFixed(1) : null };
  }
  if (r.kind === 'game' && (r.mkt === 'sp' || r.mkt === 'ml') && r.pd == null && r.pm != null) {
    const home = r.p >= 0.5, ps = home ? r.p : 1 - r.p, fair = home ? r.pm : 1 - r.pm, e = ps - fair, price = home ? r.oA : r.oB, R = RP_RULE[r.mkt];
    if (e < R.eLo || e > R.eHi || (R.minPrice && !(price >= R.minPrice))) return null;
    const [aw, hm] = String(r.game).split(' @ '), team = home ? hm : aw;
    return { type: r.mkt, eid: r.eid, sport: r.sport, who: r.game, team, game: r.game, start: r.start, pick: r.mkt === 'ml' ? `${team} ML` : `${team} ${signed(home ? r.line : -r.line)}`, p: ps, e, price,
      hit: r.y === 0 || r.y === 1 ? (home ? r.y : 1 - r.y) === 1 : null, result: r.act ? `Final ${String(r.act).replace('-', '–')}` : null };
  }
  return null;
}
// the day's card: the top few of each type by the model's own %
function card(recs) {
  const c = { sp: [], ml: [], prop: [] };
  for (const r of recs) { const x = candidate(r); if (x) c[x.type].push(x); }
  return ['sp', 'ml', 'prop'].flatMap(t => c[t].sort((a, b) => b.p - a.p || b.e - a.e).slice(0, RP_CARD[t]));
}
const rec = list => { const g = list.filter(x => x.hit !== null), w = g.filter(x => x.hit).length; return { w, l: g.length - w, n: g.length }; };

// ── Discord recaps → the homepage's profit chart (owner, Dec 8 2026: "have the chart be mostly impacted off the discord recaps since
// those are where the true plays are made"). Read from the recap text: ✅ / ❌ pick lines, a "7-3" record, a "+4.2u" total.
const WIN_RE = /✅|✔|☑|🟢|💰|\bW\b|\bWIN\b|\bHIT\b|\bCASH(ED)?\b/i, LOSS_RE = /❌|✖|🔴|\bL\b|\bLOSS\b|\bMISS(ED)?\b/i;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const msgText = m => [m.content, ...(m.embeds || []).flatMap(e => [e.title, e.description, ...(e.fields || []).flatMap(f => [f.name, f.value]), e.footer?.text])].filter(Boolean).join('\n');
// which day a recap covers: a date written in it (12/7, Dec 7), else the posting day (before noon ET = the night before)
function recapDay(text, ts) {
  const t = Date.parse(ts), y = Number(etDay(t).slice(0, 4)), pad = n => String(n).padStart(2, '0');
  let mo, d, m = text.match(/\b(1[0-2]|0?[1-9])\/(3[01]|[12]\d|0?[1-9])\b/);
  if (m) { mo = +m[1]; d = +m[2]; }
  else if ((m = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(3[01]|[12]\d|0?[1-9])\b/i))) { mo = MONTHS[m[1].toLowerCase()]; d = +m[2]; }
  if (mo) { let yy = y; if (mo === 12 && etDay(t).slice(5, 7) === '01') yy--; return `${yy}-${pad(mo)}-${pad(d)}`; }
  const hr = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(t));
  return etDay(hr < 12 ? t - 864e5 : t);
}
const UNIT_RE = /([+\-−]\s?\d+(?:\.\d+)?)\s*(?:u\b|units?\b)/i, TOTAL_KW = /record|total|net|profit|p\s*\/?\s*l|on the (day|night)|overall|day:|night:|units?:/i;
const REC_KW = /record|went|overall|total|today|tonight|last night|yesterday|day:|night:|card/i;
// one post → { day, w, l, u, est } (est = units worked out from the pick lines, not written in the post), or null
function parseRecap(m) {
  const text = msgText(m); if (!text) return null;
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  let w = 0, l = 0, picksU = 0, picksHaveU = false, est = 0, cnt = 0;
  for (const ln of lines) {
    const won = WIN_RE.test(ln), lost = LOSS_RE.test(ln); if (won === lost) continue;   // neither, or both (a legend line)
    won ? w++ : l++; cnt++;
    const um = ln.match(UNIT_RE); if (um) { picksHaveU = true; picksU += Number(um[1].replace(/[−\s]/g, c => c === '−' ? '-' : '')); }
    const odds = ln.match(/(?:^|[\s(@])([+\-]\d{3,4})\b/), stake = Number(ln.match(/\b(\d+(?:\.\d+)?)\s*u\b(?!\w)/i)?.[1]) || 1, o = odds ? Number(odds[1]) : -110;
    est += won ? stake * (o < 0 ? 100 / -o : o / 100) : -stake;
  }
  // a written record beats the counted lines ("Went 7-3 tonight")
  for (const ln of lines) { const r = REC_KW.test(ln) && ln.match(/\b(\d{1,2})\s*[-–—]\s*(\d{1,2})(?:\s*[-–—]\s*\d{1,2})?\b/);
    if (r && +r[1] + +r[2] > 0 && !/final|score/i.test(ln)) { w = +r[1]; l = +r[2]; break; } }
  // units: a total line ("Day: +4.2u", "Net +3 units") → the only unit figure in the post → the pick lines' own units → worked out
  let u = null, fromText = true;
  const tot = lines.find(ln => TOTAL_KW.test(ln) && UNIT_RE.test(ln)), all = lines.filter(ln => UNIT_RE.test(ln));
  const num = ln => Number(ln.match(UNIT_RE)[1].replace(/\s/g, '').replace('−', '-'));
  if (tot) u = num(tot); else if (all.length === 1 && cnt <= 1) u = num(all[0]); else if (picksHaveU) u = picksU;
  else if (w + l) { u = est; fromText = false; }
  if (u == null || !(w + l || u)) return null;
  return { day: recapDay(text, m.timestamp), w, l, u: +u.toFixed(2), est: !fromText };
}

// 📊 the RECAP BOT cards (owner's format, Dec 8 2026): one embed per capper —
//   "Shuzon's Recap | Dec 7" · "Net: +1.96u" · "✅ Wins (+5.81u)" + one • bullet per bet · "❌ Losses (-3.85u)" + bullets
//   ("First basket losses x4" = 4 bets) · "Last 7 Days: +18.28u" · "Overall: +98.98u". Each embed is read on its own.
const NUM = x => Number(String(x).replace(/\s/g, '').replace('−', '-'));
function parseCards(m) {
  const blocks = (m.embeds || []).map(e => [e.author?.name, e.title, e.description, ...(e.fields || []).flatMap(f => [f.name, f.value])].filter(Boolean).join('\n'));
  if (!blocks.length && m.content) blocks.push(m.content);
  const out = [];
  for (const text of blocks) {
    const who = text.match(/^\s*\**\s*([A-Za-z][\w .'-]{0,24}?)['’]s\s+Recap/im); if (!who) continue;
    const net = text.match(/Net:\s*\**\s*([+\-−]?\s*\d+(?:\.\d+)?)\s*u/i), l7 = text.match(/Last\s*7\s*Days:\s*\**\s*([+\-−]?\s*\d+(?:\.\d+)?)\s*u/i);
    let mode = null, w = 0, l = 0;
    for (const ln of text.split(/\n+/)) {
      if (/^\W*(✅|✔)|^\W*wins?\b/i.test(ln) && /wins?/i.test(ln)) { mode = 'w'; continue; }
      if (/^\W*(❌|✖)|^\W*loss(es)?\b/i.test(ln) && /loss/i.test(ln)) { mode = 'l'; continue; }
      if (/last\s*7|overall|net:/i.test(ln)) { mode = null; continue; }
      if (!mode || !/^\s*[•\-*·▪◦]/.test(ln)) continue;
      const k = Number(ln.match(/\bx\s?(\d{1,2})\b/i)?.[1]) || 1;
      mode === 'w' ? w += k : l += k;
    }
    if (!net && !(w + l)) continue;
    out.push({ capper: who[1].trim(), day: recapDay(text.split('\n').slice(0, 3).join(' '), m.timestamp), net: net ? NUM(net[1]) : null, w, l, last7: l7 ? NUM(l7[1]) : null, at: Date.parse(m.timestamp) });
  }
  return out;
}

// the recap channel: up to ~35 days of posts (4 pages of 100); the last 7 days are shown as posts, all of them feed the ledger
async function discordRecaps() {
  // tolerate how the token was pasted into Netlify: spaces/newlines, quotes, or a leading "Bot " (we add that ourselves)
  const tok = String(process.env.DISCORD_BOT_TOKEN || '').trim().replace(/^['"]+|['"]+$/g, '').replace(/^Bot\s+/i, '').trim(); if (!tok) return { on: false, invite: DISCORD_INVITE, posts: [], ledger: [] };
  try {
    let all = [], before = '';
    const cutL = Date.now() - 35 * 864e5;
    for (let page = 0; page < 4; page++) {
      const r = await fetch(`https://discord.com/api/v10/channels/${DISCORD_CHANNEL}/messages?limit=100${before ? `&before=${before}` : ''}`, { headers: { Authorization: `Bot ${tok}` } });
      if (!r.ok) { if (!all.length) return { on: true, err: r.status, invite: DISCORD_INVITE, posts: [], ledger: [] }; break; }
      const got = await r.json(); all = all.concat(got);
      if (got.length < 100 || Date.parse(got[got.length - 1].timestamp) < cutL) break;
      before = got[got.length - 1].id;
    }
    const cut = Date.now() - 7.5 * 864e5;
    const posts = all.filter(m => Date.parse(m.timestamp) > cut && (m.content || m.attachments?.length || m.embeds?.length)).slice(0, 60).map(m => ({
      id: m.id, at: m.timestamp, by: m.author?.global_name || m.author?.username || '',
      text: String(m.content || m.embeds?.map(e => [e.title, e.description].filter(Boolean).join('\n')).join('\n\n') || '').slice(0, 1500),
      img: [...(m.attachments || []).filter(a => /^image\//.test(a.content_type || '') || /\.(png|jpe?g|gif|webp)$/i.test(a.filename || '')).map(a => a.url),
        ...(m.embeds || []).map(e => e.image?.url).filter(Boolean)].slice(0, 4) }));
    const today = etDay(Date.now()), d7 = Array.from({ length: 7 }, (_, i) => etDay(Date.now() - (i + 1) * 864e5)).reverse();
    // one card per capper per day (the latest post wins if the bot re-posts)
    const cards = {};
    for (const m of all) { if (Date.parse(m.timestamp) < cutL) continue; for (const c of parseCards(m)) { const k = c.capper.toLowerCase() + '|' + c.day; if (!cards[k] || cards[k].at < c.at) cards[k] = c; } }
    let C = Object.values(cards).filter(c => c.day <= today);
    if (!C.length) {   // no bot cards: the older free-text reader, grouped by who posted
      for (const m of all) { if (Date.parse(m.timestamp) < cutL) continue; const x = parseRecap(m); if (!x) continue;
        C.push({ capper: m.author?.global_name || m.author?.username || 'Capper', day: x.day, net: x.u, w: x.w, l: x.l, last7: null, at: Date.parse(m.timestamp) }); }
    }
    const want = String(process.env.DISCORD_CAPPERS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
    if (want.length && C.some(c => want.includes(c.capper.toLowerCase()))) C = C.filter(c => want.includes(c.capper.toLowerCase()));
    // chart: every capper's net added up per day, last 30 days
    const byDay = {};
    for (const c of C) { const d = byDay[c.day] ||= { day: c.day, w: 0, l: 0, u: 0 }; d.w += c.w; d.l += c.l; d.u += c.net || 0; }
    const ledger = Object.values(byDay).sort((a, b) => a.day < b.day ? -1 : 1).slice(-30).map(d => ({ ...d, u: +d.u.toFixed(2) }));
    // 🏆 last 7 days: W-L = the bets listed on those days' cards; units = each capper's own "Last 7 Days" from his latest card (else his nets added up)
    const by = {};
    for (const c of C.filter(c => d7.includes(c.day))) {
      const x = by[c.capper.toLowerCase()] ||= { name: c.capper, w: 0, l: 0, net: 0, posts: 0, last: null, days: Object.fromEntries(d7.map(d => [d, 0])) };
      x.w += c.w; x.l += c.l; x.net += c.net || 0; x.posts++; x.days[c.day] += c.net || 0;
      if (c.last7 != null && (!x.last || x.last.day < c.day)) x.last = c;
    }
    const cappers = Object.values(by).map(x => ({ name: x.name, w: x.w, l: x.l, posts: x.posts, u: +(x.last ? x.last.last7 : x.net).toFixed(2), days: d7.map(d => +x.days[d].toFixed(2)) })).sort((a, b) => b.u - a.u);
    const team = { w: 0, l: 0, u: 0, days: d7.map(() => 0), from: d7[0], to: d7[6] };
    for (const c of cappers) { team.w += c.w; team.l += c.l; team.u += c.u; c.days.forEach((v, i) => team.days[i] += v); }
    team.u = +team.u.toFixed(2); team.days = team.days.map(v => +v.toFixed(2));
    return { on: true, invite: DISCORD_INVITE, posts, ledger, cappers, team, d7 };
  } catch { return { on: true, err: 'fetch', invite: DISCORD_INVITE, posts: [], ledger: [] }; }
}

async function build(st) {
  const now = Date.now(), today = etDay(now), days = [...Array(8)].map((_, i) => etDay(now - i * 864e5));   // today + last 7
  const byDay = {}; for (const d of days) byDay[d] = Object.values(await getJSON(st, `preds/${d}`, {}));
  // 7-day record of the daily card (yesterday back 7 days), by type
  const week = { days: [], by: { sp: [0, 0], ml: [0, 0], prop: [0, 0] }, w: 0, l: 0 };
  for (const d of days.slice(1)) { const c = card(byDay[d].filter(r => r.y === 0 || r.y === 1)), R = rec(c);
    for (const x of c) if (x.hit !== null) week.by[x.type][x.hit ? 0 : 1]++;
    week.w += R.w; week.l += R.l; week.days.push({ day: d, ...R }); }
  // yesterday's card: record + every pick with its result (hits first)
  const yd = days[1], yCard = card(byDay[yd].filter(r => r.y === 0 || r.y === 1));
  const yesterday = { day: yd, ...rec(yCard), picks: yCard.sort((a, b) => (b.hit === true) - (a.hit === true) || b.p - a.p) };
  // one free pick from today: the best prop on today's card for a game that hasn't started (else the best game pick)
  const open = byDay[today].filter(r => Date.parse(r.start) > now && r.y == null), tCard = card(open);
  const t1 = tCard.filter(x => x.type === 'prop').sort((a, b) => b.p - a.p)[0] || tCard.sort((a, b) => b.p - a.p)[0] || null;
  const teaser = t1 ? { ...t1, hit: undefined, result: undefined, by: undefined, more: Math.max(0, tCard.length - 1) } : null;
  // UnderEdge last 7 days (shown on the page only when it's winning)
  const ueAll = Object.values(await getJSON(st, 'ue/log', {})).filter(r => r.lg !== 'FIBA' && now - r.at < 7 * 864e5 && (r.y === 0 || r.y === 1) && !r.push);
  const ueW = ueAll.filter(r => r.y === 1).length, units = ueAll.reduce((a, r) => { const pr = r.price || -110; return a + (r.y === 1 ? (pr < 0 ? 100 / -pr : pr / 100) : -1); }, 0);
  const ue = { w: ueW, l: ueAll.length - ueW, units: +units.toFixed(2), show: ueAll.length >= 5 && ueW / ueAll.length >= 0.55 };
  // model report highlights: last 30 days of graded leans
  const idx = await getJSON(st, 'preds/index', {}), d30 = Object.keys(idx).sort().filter(d => d < today).slice(-30);
  const R30 = { games: [0, 0], props: [0, 0], strongProps: [0, 0], n: 0, card: [0, 0] }, cells = {};
  // daily card profit per day (1u flat at the logged price): the homepage's background chart (owner, Dec 8 2026)
  const curve = [];
  for (const d of d30) {
    const recs = days.includes(d) ? byDay[d] : Object.values(await getJSON(st, `preds/${d}`, {}));
    const g = recs.filter(r => r.y === 0 || r.y === 1); R30.n += g.length;
    let cu = 0, cw = 0, cl = 0;
    for (const x of card(g)) if (x.hit !== null) { R30.card[x.hit ? 0 : 1]++; x.hit ? cw++ : cl++; const pr = x.price || -110; cu += x.hit ? (pr < 0 ? 100 / -pr : pr / 100) : -1; }
    if (cw + cl) curve.push({ day: d, u: +cu.toFixed(2), w: cw, l: cl });
    for (const r of g) {
      const lean = r.p >= 0.5, ps = lean ? r.p : 1 - r.p, hit = (lean ? r.y : 1 - r.y) === 1; if (ps < 0.52) continue;
      if (r.kind === 'game' && (r.mkt === 'sp' || r.mkt === 'ml')) R30.games[hit ? 0 : 1]++;
      if (r.kind === 'ou') { R30.props[hit ? 0 : 1]++; if (ps >= 0.58) R30.strongProps[hit ? 0 : 1]++;
        const lb = r.line <= 1.5 ? '1.5 or less' : r.line < 10 ? '2–9.5' : r.line < 20 ? '10–19.5' : '20+', k = `${cleanLab(r.lab)}|${lean ? 'Over' : 'Under'}|${lb}`;
        const c = cells[k] ||= { n: 0, h: 0, bk: 0, nb: 0 }; c.n++; c.h += hit; if (r.pm != null) { c.bk += lean ? r.pm : 1 - r.pm; c.nb++; } }
    }
  }
  const proven = Object.entries(cells).filter(([, c]) => c.n >= 150 && c.nb >= 100 && c.h / c.n - c.bk / c.nb >= 0.03)
    .map(([k, c]) => { const [stat, side, line] = k.split('|'); return { stat, side, line, n: c.n, hit: +(c.h / c.n).toFixed(3), books: +(c.bk / c.nb).toFixed(3) }; })
    .sort((a, b) => (b.hit - b.books) - (a.hit - a.books)).slice(0, 4);
  return { at: now, week, yesterday, teaser, ue, report: { days: d30.length, ...R30, proven, curve }, discord: await discordRecaps() };
}

export default async (req) => {
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  const st = await store(), cur = await getJSON(st, 'public/home', null);
  if (cur && Date.now() - cur.at < TTL) return json(cur);
  try { const fresh = await build(st); await st.setJSON('public/home', fresh); return json(fresh); }
  catch (e) { return cur ? json(cur) : json({ error: 'build' }, 500); }
};
export const config = { path: '/api/public/home', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
