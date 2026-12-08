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

async function discordRecaps() {
  const tok = process.env.DISCORD_BOT_TOKEN; if (!tok) return { on: false, invite: DISCORD_INVITE, posts: [] };
  try {
    const r = await fetch(`https://discord.com/api/v10/channels/${DISCORD_CHANNEL}/messages?limit=60`, { headers: { Authorization: `Bot ${tok}` } });
    if (!r.ok) return { on: true, err: r.status, invite: DISCORD_INVITE, posts: [] };
    const cut = Date.now() - 7.5 * 864e5;
    const posts = (await r.json()).filter(m => Date.parse(m.timestamp) > cut && (m.content || m.attachments?.length || m.embeds?.length)).map(m => ({
      id: m.id, at: m.timestamp, by: m.author?.global_name || m.author?.username || '',
      text: String(m.content || m.embeds?.map(e => [e.title, e.description].filter(Boolean).join('\n')).join('\n\n') || '').slice(0, 1500),
      img: [...(m.attachments || []).filter(a => /^image\//.test(a.content_type || '') || /\.(png|jpe?g|gif|webp)$/i.test(a.filename || '')).map(a => a.url),
        ...(m.embeds || []).map(e => e.image?.url).filter(Boolean)].slice(0, 4) }));
    return { on: true, invite: DISCORD_INVITE, posts };
  } catch { return { on: true, err: 'fetch', invite: DISCORD_INVITE, posts: [] }; }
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
