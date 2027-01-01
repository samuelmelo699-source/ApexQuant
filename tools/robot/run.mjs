// 🤖 Opens the live site in a hidden browser so predictions, Citizen Locks and grades are saved with nobody's screen open
// (owner, Dec 23 2026). Runs on GitHub (.github/workflows/robot.yml), signs in with its own key, prints counts only: the log is public.
//   node tools/robot/run.mjs          games tipping within 2 h → save tonight's numbers; none → stop in seconds
//   node tools/robot/run.mjs watch    started by our server before tips (robot-cron.mjs): stays on the NBA or NFL page until the last close tip, so late news still updates picks
//   node tools/robot/run.mjs grade    the morning run: grade what finished
// It spends credits only when news changed a pick and ROBOT_CREDITS_DAY allows it (the server checks). It can't post alerts or change lineups; it also blocks those here.
import { pathToFileURL } from 'node:url';
const SITE = (process.env.SITE_URL || 'https://modelcitizensapp.com').replace(/\/$/, ''), KEY = process.env.ROBOT_KEY || '', WIN = 120 * 60e3;
const ESPN = { NBA: 'basketball/nba', NFL: 'football/nfl' }, wait = ms => new Promise(r => setTimeout(r, ms));
export const soon = (events, now = Date.now()) => (events || []).filter(e => e.status?.type?.state === 'pre' && Date.parse(e.date) > now && Date.parse(e.date) - now < WIN).length;
export async function sportsSoon(get = u => fetch(u, { signal: AbortSignal.timeout(15e3) }).then(r => { if (!r.ok) throw new Error('ESPN ' + r.status); return r.json(); })) {
  const out = []; for (const [sp, p] of Object.entries(ESPN)) { const d = await get(`https://site.api.espn.com/apis/site/v2/sports/${p}/scoreboard`); if (soon(d.events)) out.push(sp); } return out;
}
// what the page may send: its sign-in, predictions and locks. Everything else that writes is dropped.
export const mayWrite = u => /^\/api\/(access\/(login|me|account)|data\/(preds|pieces))$/.test(new URL(u).pathname);
export async function guard(page) {
  await page.route('**/api/**', r => { const q = r.request(); return ['GET', 'HEAD'].includes(q.method()) || mayWrite(q.url()) ? r.fallback() : r.abort(); });
}
export async function signIn(page) {
  await page.goto(SITE + '/', { waitUntil: 'domcontentloaded', timeout: 60e3 });
  const s = await page.evaluate(async key => { const r = await fetch('/api/access/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) }), j = await r.json().catch(() => ({}));
    if (j.token) localStorage.setItem('apexquant.access', j.token); return j.token ? 'ok' : `${r.status} ${j.error || ''}`; }, KEY);
  if (s !== 'ok') throw new Error('sign-in refused: ' + s);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60e3 });
  await page.waitForFunction(() => typeof APP !== 'undefined' && ACC.me && SERVER.on, null, { timeout: 60e3 });
}
export async function saveSport(page, sp) {
  await page.evaluate(sp => { document.querySelector(`#sportPills [data-sport="${sp}"]`)?.click(); }, sp); await wait(1500);
  await page.evaluate(() => { document.querySelector('#viewNav [data-view="props"]')?.click(); });
  // tonight's games simulated with players, and the lines loader finished
  await page.waitForFunction(sp => APP.sport === sp && !AF.busy && [...APP.simCache.values()].some(s => s.ev.sport === sp && s.ev.state === 'pre' && s.players?.length), sp, { timeout: 150e3, polling: 2000 }).catch(() => {});
  await wait(20e3);
  await page.waitForFunction(() => !AF.busy, null, { timeout: 90e3, polling: 2000 }).catch(() => {});
  await page.evaluate(async () => { await pvLoad(); logPredictions(); STORE.pf = { ...(STORE.pf || {}), sub: 'pieces' }; PVR.logAt = 0; renderPropFinder(true); }); await wait(8000);
  if(sp==='NBA')await page.evaluate(async()=>{if(typeof pvrReview==='function'){const day=etDayOf(Date.now());await pvrLoad(day,true);await pvrReview(day,'NBA',true);}});
  await page.evaluate(() => predsPush()); await wait(3000);
  return page.evaluate(sp => { const now = Date.now(), mine = PRED.list.filter(r => r.sport === sp && Date.parse(r.start) > now && r.t > now - 10 * 60e3);
    return { sport: sp, games: new Set(mine.map(r => r.eid)).size, gamePicks: mine.filter(r => r.kind === 'game').length, propPicks: mine.filter(r => r.kind !== 'game').length, waitingToSave: mine.filter(r => r.su !== predSig(r)).length, locks: (PVR.days[etDayOf(now)] || []).filter(x => x.sport === sp).length }; }, sp);
}
// Stay open until no game of this sport tips within WATCH minutes. The page re-checks injuries, lineups and picks by itself (dayTick); this pushes what changed.
const WATCH = 45 * 60e3;
export async function watch(page, sp, { every = 60e3, max = 150 * 60e3 } = {}) {
  const end = Date.now() + max; let n = 0, s = {};
  do {
    await wait(every); n++;
    s = await page.evaluate(async ({ sp, WATCH }) => { const now = Date.now(), up = [...REG.events.values()].filter(e => e.sport === sp && e.state === 'pre' && Date.parse(e.start) > now && Date.parse(e.start) - now < WATCH);
      if (typeof dayTick === 'function') await dayTick(); if (sp === 'NBA' && typeof pvrReview === 'function') { const day = etDayOf(now); await pvrLoad(day, true); await pvrReview(day, 'NBA', true); } await predsPush();
      const L = PRED.list.filter(r => r.sport === sp && r.entry && etDayOf(Date.parse(r.start)) === etDayOf(now)), c = a => L.filter(r => r.entry.action === a).length;
      return { games: up.length, flipped: c('flipped'), dropped: c('withdrawn'), waitingToSave: PRED.list.filter(r => r.sport === sp && Date.parse(r.start) > now && r.su !== predSig(r)).length }; }, { sp, WATCH });
  } while (s.games && Date.now() < end);
  return { sport: sp, checks: n, ...s };
}
export async function grade(page) {
  await wait(60e3); await page.evaluate(async () => { await predsSyncRecent(); await gradeAll(true); await predsPush(); }); await wait(5000);
  return page.evaluate(() => { const d = etDayOf(Date.now() - 864e5), L = PRED.list.filter(r => etDayOf(Date.parse(r.start)) === d); return { day: d, picks: L.length, graded: L.filter(r => r.y === 0 || r.y === 1).length }; });
}
async function main() {
  if (process.argv[2] === 'check') { let go = 'yes'; try { go = (await sportsSoon()).length ? 'yes' : 'no'; } catch {} return void console.log('run=' + go); }   // before the browser is installed
  const mode = ['grade', 'watch'].includes(process.argv[2]) ? process.argv[2] : 'save';
  if (!KEY) { console.log('ROBOT_KEY is not set: nothing to do'); process.exitCode = 1; return; }
  const sports = mode === 'grade' ? ['NBA'] : await sportsSoon(); if (!sports.length) return void console.log('no NBA or NFL game in the next 2 hours');
  const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright').then(m => m.default?.chromium ? m.default : m);
  const b = await chromium.launch(); let bad = 0;
  try {
    const page = await (await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'America/New_York', serviceWorkers: 'block' })).newPage(); let errs = 0; page.on('pageerror', () => errs++);
    await guard(page); await signIn(page);
    if (mode === 'grade') console.log(JSON.stringify(await grade(page)));
    else for (const sp of sports) { const r = await saveSport(page, sp); console.log(JSON.stringify(r)); if (!r.gamePicks || r.waitingToSave) bad++; if (mode === 'watch' && sports.length === 1) console.log(JSON.stringify(await watch(page, sp))); }
    if (mode === 'watch' && sports.length > 1) for (let i = 0; i < 6; i++) for (const sp of sports) { await saveSport(page, sp); console.log(JSON.stringify(await watch(page, sp, { max: 4 * 60e3 }))); }   // both leagues on: take turns
    if (errs) console.log('page errors', errs);
  } finally { await b.close(); }
  if (bad) { console.log('something was not saved'); process.exitCode = 1; }
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch(e => { console.log('failed:', String(e.message).split('\n')[0].slice(0, 160)); process.exitCode = 1; });
