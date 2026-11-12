// Verify Prop Finder's book numbers against raw sportsbook data: one real NBA game, 3 markets (≈3 credits).
import { chromium } from 'playwright';
const SITE = 'https://modelcitizenapp.netlify.app';
const evs = await (await fetch(`${SITE}/api/odds/basketball_nba/events`)).json();
const ev = evs.filter(e => Date.parse(e.commence_time) > Date.now()).sort((a, b) => Date.parse(a.commence_time) - Date.parse(b.commence_time))[0];
console.log('GAME', ev.away_team, '@', ev.home_team, ev.commence_time);
const r = await fetch(`${SITE}/api/odds/basketball_nba/events/${ev.id}/odds?regions=us&markets=player_points,player_rebounds,player_assists&oddsFormat=american&_c=3600`);
console.log('credits left', r.headers.get('x-requests-remaining'), 'cache', r.headers.get('x-cache'));
const data = await r.json();
// independent answer from the raw prices
const dec = a => a > 0 ? 1 + a / 100 : 1 + 100 / -a, raw = {};
for (const bm of data.bookmakers) for (const m of bm.markets) for (const o of m.outcomes) { const k = `${o.description}|${m.key}`; (raw[k] ||= []).push({ book: bm.title, side: o.name, line: o.point, price: o.price }); }
const truth = {};
for (const [k, qs] of Object.entries(raw)) { const cnt = {}; for (const q of qs) (cnt[q.line] ||= new Set()).add(q.book);
  const line = +Object.entries(cnt).sort((a, b) => b[1].size - a[1].size)[0][0], at = qs.filter(q => q.line === line);
  const best = s => at.filter(q => q.side === s).sort((a, b) => dec(b.price) - dec(a.price))[0];
  truth[k] = { line, over: best('Over'), under: best('Under'), books: cnt[line].size, allBooks: [...new Set(qs.map(q => q.book))].length, lines: Object.keys(cnt).join('/') }; }
// the app's own code, in the real page
const b = await chromium.launch(), p = await b.newPage();
await p.route(/espn\.com/, r => r.abort()); await p.goto(SITE + '/'); await p.waitForTimeout(4000);
const app = await p.evaluate(d => { const groups = buildGroups(d, 'NBA'), out = {}; for (const g of groups.values()) { const m = mainLineQuotes(g); if (m) out[`${g.player}|${g.base}`] = { line: m.line, over: m.over && { price: m.over.price, book: m.over.title || m.over.book }, under: m.under && { price: m.under.price, book: m.under.title || m.under.book }, books: m.nBooks }; } return out; }, data);
await b.close();
let same = 0, diff = 0, missing = 0;
for (const [k, t] of Object.entries(truth)) { const a = app[k] || app[k.replace('player_points', 'player_points').replace(/\|player_/, '|player_')];
  const ak = Object.keys(app).find(x => x.split('|')[0] === k.split('|')[0] && t && (x.split('|')[1] === k.split('|')[1] || k.split('|')[1].endsWith(x.split('|')[1]) || x.split('|')[1].endsWith(k.split('|')[1].replace('player_', ''))));
  const A = a || (ak && app[ak]); if (!A) { missing++; if (missing <= 5) console.log('MISSING in app', k); continue; }
  const ok = A.line === t.line && A.over?.price === t.over?.price && A.under?.price === t.under?.price;
  if (ok) same++; else { diff++; if (diff <= 8) console.log('DIFF', k, '| raw', t.line, t.over?.price, t.over?.book, '/', t.under?.price, t.under?.book, '| app', A.line, A.over?.price, A.over?.book, '/', A.under?.price, A.under?.book); }
}
console.log(`RESULT ${Object.keys(truth).length} player-markets: identical ${same}, different ${diff}, missing ${missing} | app keys sample ${Object.keys(app).slice(0, 3).join(', ')}`);
const ex = Object.entries(truth).slice(0, 4); for (const [k, t] of ex) console.log('EXAMPLE', k, `line ${t.line} (${t.books} of ${t.allBooks} books; lines seen ${t.lines}) best O ${t.over?.price} ${t.over?.book} | best U ${t.under?.price} ${t.under?.book}`);
