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
const RP_RULE = { sp: { eLo: .03, eHi: .10, minPrice: -200 }, ml: { eLo: .03, eHi: .06, minPrice: -250 }, prop: { eLo: .03, eHi: .12, pLo: .58, pHi: .70 } };
const etDay = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(t);
const amImp = o => o == null ? null : o < 0 ? -o / (-o + 100) : 100 / (o + 100);
const signed = x => (x > 0 ? '+' : '') + x;
const cleanLab = l => String(l || '').replace(/^(NBA|NFL|NHL|CFB|CBB) /, '');

// a record's raw model %: since Dec 23 2026 `p` is the shown (lightly cut) prop % and `pr` the raw one; every rule here reads the raw %
const rawP = r => r.kind === 'ou' && r.pr != null ? r.pr : r.p;
// one record → a card candidate (or null), same rule as recapPlays in index.html; graded or not
function candidate(r) {
  if (r.kind === 'ou') {
    const over = r.p >= 0.5, ps = over ? r.p : 1 - r.p, rw = over ? rawP(r) : 1 - rawP(r), price = over ? r.oA : r.oB; if (!price) return null;
    const fair = r.pm != null ? (over ? r.pm : 1 - r.pm) : amImp(price), e = rw - fair, R = RP_RULE.prop;
    if (rw < R.pLo || rw > R.pHi || e < R.eLo || e > R.eHi) return null;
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
// 🏅 Proven spots as of a day (owner, Dec 14 2026: "lean into proven spots … make those the free pick and the daily card").
// Cells = stat × side × line size, built ONLY from graded leans (52%+) of the PV_DAYS days BEFORE that day, so a day's card never
// uses its own results. Proven = PV_N+ graded, PV_NB+ with the books' no-vig %, hit rate PV_EDGE+ over the books' no-vig %.
// From PV_FROM on, the card's props are proven-spot props first (model 55–80% on that side, price not worse than no-vig, one per
// player), filled with the old rule. Keep this in sync with recapPlays / pvCard in index.html.
const PV_FROM = '2026-12-14', PV_DAYS = 30, PV_N = 150, PV_NB = 100, PV_EDGE = 0.03;
const lbOf = l => l <= 1.5 ? '1.5 or less' : l < 10 ? '2–9.5' : l < 20 ? '10–19.5' : '20+';
const pvKey = r => `${cleanLab(r.lab)}|${r.p >= 0.5 ? 'Over' : 'Under'}|${lbOf(r.line)}`;
function pvAdd(cells, recs) {
  for (const r of recs) {
    if (r.kind !== 'ou' || !(r.y === 0 || r.y === 1) || r.p == null) continue;
    const lean = r.p >= 0.5, rw = lean ? rawP(r) : 1 - rawP(r); if (rw < 0.52) continue;
    const c = cells[pvKey(r)] ||= { n: 0, h: 0, bk: 0, nb: 0 }; c.n++; c.h += (lean ? r.y : 1 - r.y) === 1; if (r.pm != null) { c.bk += lean ? r.pm : 1 - r.pm; c.nb++; }
  }
  return cells;
}
function pvProven(cells) {
  const out = {};
  for (const [k, c] of Object.entries(cells)) if (c.n >= PV_N && c.nb >= PV_NB && c.h / c.n - c.bk / c.nb >= PV_EDGE) out[k] = { n: c.n, hit: +(c.h / c.n).toFixed(3), books: +(c.bk / c.nb).toFixed(3) };
  return out;
}
// 🏅 Proven = the PLAYER (owner, Dec 23 2026), from PV2_FROM on: the model's graded leans on him this season, all his props together, hit
// PV2.hit+ over PV2.g+ games and PV2.edge+ over the books' no-vig %, all from days BEFORE that day; and the shown (cut) model % on tonight's
// pick is PV2.p+. NBA + NFL. Days before PV2_FROM keep the old stat × side × line-size spots, so past cards don't change.
export const PV2_FROM = '2026-12-24', PV2 = { from: '2026-10-01', g: 6, hit: 0.6, edge: 0.05, p: 0.63 };
const PC_K = 0.75, PV2_RAW = 1 / (1 + Math.pow((1 - PV2.p) / PV2.p, 1 / PC_K));   // PV2.p on the raw % scale (PC_K = index.html)
export function pvpDay(recs) {   // one day's leans per player: 'NBA|id' → [picks, hits, books' % summed, picks with a books' %, games, name, team]
  const out = {}, gs = {};
  for (const r of recs) {
    if (r.kind !== 'ou' || !(r.y === 0 || r.y === 1) || r.p == null || !r.pid || !(r.sport === 'NBA' || r.sport === 'NFL')) continue;
    const o = r.p >= 0.5; if ((o ? rawP(r) : 1 - rawP(r)) < 0.52) continue;
    const k = `${r.sport}|${r.pid}`, c = out[k] ||= [0, 0, 0, 0, 0, r.player || '', r.team || '']; c[0]++; c[1] += o ? r.y : 1 - r.y; if (r.pm != null) { c[2] += o ? r.pm : 1 - r.pm; c[3]++; }
    (gs[k] ||= new Set()).add(r.eid); c[4] = gs[k].size;
  }
  for (const c of Object.values(out)) c[2] = +c[2].toFixed(4); return out;
}
export function pvpTable(days, before) {   // saved days → the proven players as of `before`
  const T = {}, out = {};
  for (const d of Object.keys(days).sort()) { if (d >= before || d < PV2.from) continue; for (const [k, c] of Object.entries(days[d].t)) { const a = T[k] ||= [0, 0, 0, 0, 0, '', '']; for (let i = 0; i < 5; i++) a[i] += c[i]; a[5] = c[5]; a[6] = c[6]; } }
  for (const [k, [n, h, b, nb, g, who, team]] of Object.entries(T)) { if (g < PV2.g || !nb) continue; const hit = h / n, books = b / nb;
    if (hit >= PV2.hit && hit - books >= PV2.edge) out['P:' + k] = { n, w: h, g, hit: +hit.toFixed(3), books: +books.toFixed(3), who, team }; }
  return out;
}
const pvRank = c => (c.hit - c.books) * (c.g ? c.g / (c.g + PV2.g) : 1);   // short records count less
function pvCandidate(r, pv) {
  if (r.kind !== 'ou' || r.p == null) return null;
  const me = pv[`P:${r.sport}|${r.pid}`], cell = me || pv[pvKey(r)]; if (!cell) return null;
  const over = r.p >= 0.5, ps = over ? r.p : 1 - r.p, rw = over ? rawP(r) : 1 - rawP(r), price = over ? r.oA : r.oB; if (!price || (me ? rw < PV2_RAW : rw < 0.55 || rw > 0.80)) return null;
  const fair = r.pm != null ? (over ? r.pm : 1 - r.pm) : amImp(price); if (rw - fair < 0) return null;
  const a = Number(r.act);
  return { type: 'prop', pv: cell, eid: r.eid, sport: r.sport, who: r.player, team: r.team, game: r.game, start: r.start, pick: `${over ? 'Over' : 'Under'} ${r.line} ${cleanLab(r.lab)}`, p: ps, e: rw - fair, price,
    proj: r.mu ?? null, hit: r.y === 0 || r.y === 1 ? (over ? r.y : 1 - r.y) === 1 : null,
    result: Number.isFinite(a) ? `${a} ${cleanLab(r.lab)}` : null, by: Number.isFinite(a) ? +Math.abs(a - r.line).toFixed(1) : null };
}
// the day's card: the top few of each type by the model's own %; props from proven spots first when pv is given
function card(recs, pv) {
  const c = { sp: [], ml: [], prop: [] }, pp = [];
  for (const r of recs) { const x = candidate(r); if (x) c[x.type].push(x); if (pv) { const y = pvCandidate(r, pv); if (y) pp.push(y); } }
  const top = t => c[t].sort((a, b) => b.p - a.p || b.e - a.e).slice(0, RP_CARD[t]);
  if (!pv) return ['sp', 'ml', 'prop'].flatMap(top);
  const props = [], who = new Set(), add = x => { if (props.length < RP_CARD.prop && !who.has(x.who)) { who.add(x.who); props.push(x); } };
  pp.sort((a, b) => pvRank(b.pv) - pvRank(a.pv) || b.p - a.p).forEach(add);
  c.prop.sort((a, b) => b.p - a.p || b.e - a.e).forEach(add);
  return [...top('sp'), ...top('ml'), ...props];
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

// Explicit product keys only. Unknown sports and NCAA basketball are retained.
const inactiveSport=s=>/^(?:NHL|CFB|NCAAF|SOC|SOCCER|EPL|LALIGA|SERIEA|BUNDES|LIGUE1|MLS|UCL|UEL|UECL|CHAMP|ERED|PRIM|LIGAMX|SPL|BRA)(?::|$)/i.test(String(s||''));
const inactiveFeed=s=>/^(?:icehockey_nhl|americanfootball_ncaaf|soccer_[a-z0-9_]+)$/i.test(String(s||''));
// markets taken off the site are removed from the record too (owner, Dec 20 2026: 20+ / 30+ point milestones "remove entirely … from the history books")
const REMOVED_MKT=new Set(['nba_20','nba_30']);
const keepRecord=r=>!inactiveSport(r?.sport)&&!inactiveSport(r?.k)&&!inactiveFeed(r?.sportKey)&&!REMOVED_MKT.has(r?.market);
async function build(st) {
  const now = Date.now(), today = etDay(now), days = [...Array(8)].map((_, i) => etDay(now - i * 864e5));   // today + last 7
  const byDay = {}; for (const d of days) byDay[d] = Object.values(await getJSON(st, `preds/${d}`, {})).filter(keepRecord);
  // 🏅 proven spots as of each day: graded leans of the PV_DAYS days before it (loaded once, shared with the 30-day report)
  const idx0 = await getJSON(st, 'preds/index', {}), allD = Object.keys(idx0).sort(), recsOf = {};
  const getDay = async d => recsOf[d] ||= (byDay[d] || Object.values(await getJSON(st, `preds/${d}`, {})).filter(keepRecord));
  // per-player totals by day, saved (preds/pvp) so only new or changed days are read again; not complete yet = no proven players
  const PVP = await getJSON(st, 'preds/pvp', { days: {} }), upd = await getJSON(st, 'preds/upd', {}), stampOf = d => `${upd[d] || 0}:${idx0[d] || 0}`;
  let pvpOk = false;
  try { const t0 = Date.now(), todo = allD.filter(d => d >= PV2.from && d < today && PVP.days[d]?.s !== stampOf(d)); let i = 0;
    for (; i < todo.length && Date.now() - t0 < 6000; i += 6) await Promise.all(todo.slice(i, i + 6).map(async d => { PVP.days[d] = { s: stampOf(d), t: pvpDay(await getDay(d)) }; }));
    pvpOk = i >= todo.length; if (todo.length) await st.setJSON('preds/pvp', PVP); } catch (e) { console.warn('pvp', e?.message); }
  const pvMemo = {}, pvFor = async d => { if (d < PV_FROM) return null; if (pvMemo[d]) return pvMemo[d];
    if (d >= PV2_FROM) return (pvMemo[d] = pvpOk ? pvpTable(PVP.days, d) : {});
    const from = etDay(Date.parse(d + 'T12:00:00Z') - PV_DAYS * 864e5), cells = {};
    for (const x of allD) if (x < d && x >= from) pvAdd(cells, await getDay(x));
    return (pvMemo[d] = pvProven(cells)); };
  // 7-day record of the daily card (yesterday back 7 days), by type
  const week = { days: [], by: { sp: [0, 0], ml: [0, 0], prop: [0, 0] }, w: 0, l: 0 };
  for (const d of days.slice(1)) { const c = card(byDay[d].filter(r => r.y === 0 || r.y === 1), await pvFor(d)), R = rec(c);
    for (const x of c) if (x.hit !== null) week.by[x.type][x.hit ? 0 : 1]++;
    week.w += R.w; week.l += R.l; week.days.push({ day: d, ...R }); }
  // yesterday's card: record + every pick with its result (hits first)
  const yd = days[1], yCard = card(byDay[yd].filter(r => r.y === 0 || r.y === 1), await pvFor(yd));
  const yesterday = { day: yd, ...rec(yCard), picks: yCard.sort((a, b) => (b.hit === true) - (a.hit === true) || b.p - a.p) };
  // one free pick from today: the best prop on today's card for a game that hasn't started (else the best game pick)
  const open = byDay[today].filter(r => Date.parse(r.start) > now && r.y == null), tCard = card(open, await pvFor(today));
  // a proven-spot prop first (biggest edge over the books in its spot), else the best prop, else the best game pick
  const t1 = tCard.filter(x => x.pv).sort((a, b) => pvRank(b.pv) - pvRank(a.pv) || b.p - a.p)[0]
    || tCard.filter(x => x.type === 'prop').sort((a, b) => b.p - a.p)[0] || tCard.sort((a, b) => b.p - a.p)[0] || null;
  const teaser = t1 ? { ...t1, hit: undefined, result: undefined, by: undefined, more: Math.max(0, tCard.length - 1) } : null;
  // UnderEdge last 7 days (shown on the page only when it's winning)
  const ueAll = Object.values(await getJSON(st, 'ue/log', {})).filter(r => r.lg !== 'FIBA' && now - r.at < 7 * 864e5 && (r.y === 0 || r.y === 1) && !r.push);
  const ueW = ueAll.filter(r => r.y === 1).length, units = ueAll.reduce((a, r) => { const pr = r.price || -110; return a + (r.y === 1 ? (pr < 0 ? 100 / -pr : pr / 100) : -1); }, 0);
  const ue = { w: ueW, l: ueAll.length - ueW, units: +units.toFixed(2), show: ueAll.length >= 5 && ueW / ueAll.length >= 0.55 };
  // model report highlights: last 30 days of graded leans
  const idx = idx0, d30 = Object.keys(idx).sort().filter(d => d < today).slice(-30);
  const R30 = { games: [0, 0], props: [0, 0], strongProps: [0, 0], n: 0, card: [0, 0] }, cells = {};
  // daily card profit per day (1u flat at the logged price): the homepage's background chart (owner, Dec 8 2026)
  const curve = [];
  for (const d of d30) {
    const recs = await getDay(d);
    const g = recs.filter(r => r.y === 0 || r.y === 1); R30.n += g.length;
    let cu = 0, cw = 0, cl = 0;
    for (const x of card(g, await pvFor(d))) if (x.hit !== null) { R30.card[x.hit ? 0 : 1]++; x.hit ? cw++ : cl++; const pr = x.price || -110; cu += x.hit ? (pr < 0 ? 100 / -pr : pr / 100) : -1; }
    if (cw + cl) curve.push({ day: d, u: +cu.toFixed(2), w: cw, l: cl });
    for (const r of g) {
      const lean = r.p >= 0.5, ps = lean ? r.p : 1 - r.p, hit = (lean ? r.y : 1 - r.y) === 1, rw = lean ? rawP(r) : 1 - rawP(r); if (rw < 0.52) continue;
      if (r.kind === 'game' && (r.mkt === 'sp' || r.mkt === 'ml')) R30.games[hit ? 0 : 1]++;
      if (r.kind === 'ou') { R30.props[hit ? 0 : 1]++; if (rw >= 0.58) R30.strongProps[hit ? 0 : 1]++;
        const lb = r.line <= 1.5 ? '1.5 or less' : r.line < 10 ? '2–9.5' : r.line < 20 ? '10–19.5' : '20+', k = `${cleanLab(r.lab)}|${lean ? 'Over' : 'Under'}|${lb}`;
        const c = cells[k] ||= { n: 0, h: 0, bk: 0, nb: 0 }; c.n++; c.h += hit; if (r.pm != null) { c.bk += lean ? r.pm : 1 - r.pm; c.nb++; } }
    }
  }
  const proven = Object.entries(cells).filter(([, c]) => c.n >= 150 && c.nb >= 100 && c.h / c.n - c.bk / c.nb >= 0.03)
    .map(([k, c]) => { const [stat, side, line] = k.split('|'); return { stat, side, line, n: c.n, hit: +(c.h / c.n).toFixed(3), books: +(c.bk / c.nb).toFixed(3) }; })
    .sort((a, b) => (b.hit - b.books) - (a.hit - a.books)).slice(0, 4);
  // since PV2_FROM the homepage names players instead of stat spots
  const pvNow = today >= PV2_FROM ? Object.values(await pvFor(today)).sort((a, b) => pvRank(b) - pvRank(a)).slice(0, 4) : null;
  // proven spots per day for the app's Daily Recap card (same cells, so the app and this page show the same card)
  const pv = { from: PV_FROM, ok: pvpOk, p: PV2.p, now: pvpOk ? pvpTable(PVP.days, today) : null, days: {} }; for (const d of days) { const x = await pvFor(d); if (x) pv.days[d] = x; }
  return { at: now, week, yesterday, teaser, ue, report: { days: d30.length, ...R30, proven: pvNow || proven, curve }, pv, discord: await discordRecaps() };
}

export default async (req) => {
  if (!sameSite(req)) return json({ error: 'forbidden' }, 403);
  const st = await store(), cur = await getJSON(st, 'public/home', null);
  if (cur && cur.pv && 'now' in cur.pv && Date.now() - cur.at < TTL) return json(cur);
  try { const fresh = await build(st); await st.setJSON('public/home', fresh); return json(fresh); }
  catch (e) { return cur ? json(cur) : json({ error: 'build' }, 500); }
};
export const config = { path: '/api/public/home', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
