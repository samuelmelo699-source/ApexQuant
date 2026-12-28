// Page checks in a real browser with fake data: node tests/site.mjs [folder]   (default: the built site in out/, else the repo)
// Opens every tab at phone and desktop width: no script errors, no sideways scroll, no paid odds calls. Then the owner's hard rules.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').then(m => m.default?.chromium ? m.default : m);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { html: 'text/html', js: 'text/javascript', json: 'application/json', png: 'image/png', webmanifest: 'application/json' };
const browser = await chromium.launch(); let bad = 0;
const t = async (name, f) => { try { await f(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); } };
async function open(dir, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } }), errors = [], paid = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => {
    const u = new URL(r.request().url()); if (/\/api\/odds\/.*\/odds/.test(u.pathname)) paid.push(u.pathname);
    const f = path.join(dir, u.pathname === '/' ? 'index.html' : u.pathname);
    if (u.host === 'app.local' && !u.pathname.startsWith('/api/') && existsSync(f)) return r.fulfill({ status: 200, contentType: TYPES[f.split('.').pop()] || 'text/plain', body: readFileSync(f) });
    if (/fonts\.g/.test(u.host)) return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('http://app.local/'); await page.waitForTimeout(1500);
  return { page, errors, paid };
}
// the same made-up games on every build: model numbers per sport, with two very different sets of book lines
const sims = page => page.evaluate(() => {
  const out = {};
  for (const [sp, a, h] of [['NBA', 3, -2], ['NFL', 2, 1], ['CBB', 6, 1]]) {
    const ev = { eventId: 't1', sport: sp, state: 'pre', start: '2099-01-01T00:00:00Z', awayAbbr: 'AAA', homeAbbr: 'HHH', awayName: 'A', homeName: 'H', away: 'A', home: 'H', awayTeamId: 'a', homeTeamId: 'h', odds: {}, awayColors: [], homeColors: [] };
    REG.events.set(`${sp}:t1`, ev);
    const run = L => { const P = paramsFor(ev); P.ratings = { away: { ...P.ratings.away, off: a, def: 0 }, home: { ...P.ratings.home, off: h, def: 0 } }; Object.assign(P.lines, L); const s = simulate(ev, P); return [s.pHome, s.avgHome, s.avgAway].map(x => +x.toFixed(5)); };
    out[sp] = [run({ spread: -9.5, total: 150, homeMl: -500, awayMl: 380 }), run({ spread: 7.5, total: 250, homeMl: 300, awayMl: -380 })];
  }
  return out;
});
// UnderEdge: the owner's rules on fixed game situations
const under = page => page.evaluate(() => {
  const g = (lg, period, clock, as, hs, pre, live, x = {}) => ({ id: 'x' + Math.random(), lg, state: 'in', period, clock, as, hs, pre, liveAuto: { line: live, under: -110, t: Date.now() }, hc: '2', ac: '2', hq: [], aq: [], ...x });
  const s = (n, G) => { (UE.fresh ||= {})[G.id] = { at: Date.now(), line: G.liveAuto.line }; const e = ueEval(G); return `${n}: ${e.status} ${e.trig.map(x => x.k)} ${e.traps.map(x => x.k)}`; };
  return [s('college spike +10', g('NCAA', 1, 6, 24, 25, 140, 150)), s('no pregame total', g('NCAA', 1, 6, 28, 33, null, 150)), s('close 2nd half', g('NCAA', 2, 9, 55, 56, 140, 150)),
    s('blowout with 14 left', g('NCAA', 2, 14, 30, 52, 140, 146)), s('blowout with 8 left', g('NCAA', 2, 8, 42, 66, 140, 146)), s('small-school blowout', g('NCAA', 2, 8, 42, 66, 140, 146, { hc: '99', ac: '99' })),
    s('blowout with 5 left', g('NCAA', 2, 5, 47, 72, 140, 146)), s('NBA blowout alone', g('NBA', 4, 11, 70, 100, 228, 230)), s('women 5 into the 3rd', g('WNCAA', 3, 5, 24, 48, 125, 128)),
    s('stuck halftime clock (SC Upstate-Miami)', ueFixClock(g('NCAA', 2, 0, 34, 54, 150.5, 165.5, { hq: [54], aq: [34] })))];
});
const dirs = process.argv[2] ? [path.resolve(process.argv[2])] : existsSync(path.join(root, 'out')) ? [root, path.join(root, 'out')] : [root], got = [];
for (const dir of dirs) {
  const lab = path.relative(root, dir) || 'source';
  for (const w of [390, 1280]) await t(`[${lab}] every tab opens at ${w}px`, async () => {
    const { page, errors, paid } = await open(dir, w);
    const views = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-view]')].map(b => b.dataset.view))]);
    assert.ok(views.length > 10, `only ${views.length} tabs found`); const wide = [];
    for (const v of views) if (await page.evaluate(async v => { (document.querySelector(`#viewNav [data-view="${v}"]`) || document.querySelector(`[data-view="${v}"]`)).click(); await new Promise(r => setTimeout(r, 300)); return document.documentElement.scrollWidth > innerWidth + 1; }, v)) wide.push(v);
    await page.close(); assert.deepEqual(errors, []); assert.deepEqual(wide, [], 'sideways scroll'); assert.deepEqual(paid, [], 'paid odds calls');
  });
  await t(`[${lab}] book lines never move the model's own numbers`, async () => {
    const { page, errors } = await open(dir, 1280), S = await sims(page); got.push(JSON.stringify([S, await under(page)])); await page.close();
    assert.deepEqual(errors, []); for (const [sp, [a, b]] of Object.entries(S)) assert.deepEqual(a, b, sp);
  });
}
await t('First Basket stays on a slate until every game is final', async () => {
  const { page, errors } = await open(dirs[0], 1280), r = await page.evaluate(() => {
    const H = 36e5, now = Date.now(), T = scDay(now), Y = scDay(now - 24 * H), at = (d, h) => Date.parse(`${d}T${h}:00:00-05:00`), N = scDay(now + 24 * H);
    const set = L => { for (const k of [...REG.events.keys()]) if (k.startsWith('NBA:')) REG.events.delete(k); L.forEach(([st, t], i) => REG.events.set('NBA:s' + i, { eventId: 's' + i, sport: 'NBA', state: st, start: new Date(t).toISOString() })); return fbSlateDay(); };
    const out = [set([['post', at(Y, 19)], ['in', at(Y, 22)], ['pre', at(N, 19)]]) === Y, set([['post', at(Y, 19)], ['pre', at(N, 19)]]) === N, set([['pre', now - 9 * H], ['pre', at(N, 19)]]) === N, set([]) === T]; set([]); return out; });
  await page.close(); assert.deepEqual(errors, []); assert.deepEqual(r, [true, true, true, true], 'late game, all final, called off, no games');
});
if (got.length === 2) await t('the built site gives the same numbers as the source', () => assert.equal(got[1], got[0]));
if (got[0]) await t('UnderEdge rules', () => {
  const U = JSON.parse(got[0])[1]; if (process.env.SHOW) console.log(U.join('\n') + '\n' + JSON.stringify(JSON.parse(got[0])[0]));
  assert.deepEqual(U, JSON.parse(readFileSync(new URL('./underedge.json', import.meta.url), 'utf8')), 'if you changed a rule on purpose, update tests/underedge.json');
});
await browser.close(); if (bad) process.exitCode = 1;
