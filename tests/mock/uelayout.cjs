// UnderEdge on a busy night, phone to desktop: nothing cut off, overlapping or wider than the screen; tap targets; game panel fits
const open = require('./base.cjs'), TAG = process.env.TAG || 'new';
(async () => { let bad = 0;
for (const W of (process.env.WS || '1440,1024,768,390,320').split(',').map(Number)) { const { page, browser, errors } = await open(W, { route: () => null });
  await page.waitForTimeout(3800);
  await page.evaluate(() => { document.querySelectorAll('#boot,.boot,.splash').forEach(e => e.remove()); window.ueRefresh = async () => {}; window.ueSync = async () => {}; window.ueVerWait = () => false; APP.sport = 'CBB'; try { renderChrome(); } catch {} document.querySelector('#viewNav [data-view="ue"]')?.click();
    const now = Date.now(), st = ueSt(); Object.assign(st, { mode: 'live', lg: 'ALL', show: 'all', hideTraps: false }); UE.lgAt = { NCAA: now }; UE.next = now + 18e3; UE.shAt = now;
    const mk = (id, lg, a, h, as, hs, period, clock, pre, line, hc = '7', x = {}) => ({ id: lg + ':' + id, lg, state: 'in', start: new Date(now - 36e5).toISOString(), period, clock, a, h, aa: a.slice(0, 4).toUpperCase(), ha: h.slice(0, 4).toUpperCase(), af: a, hf: h, as, hs, hq: [Math.round(hs * .55), hs - Math.round(hs * .55)], aq: [Math.round(as * .5), as - Math.round(as * .5)], hc, ac: '45', pre, detail: `${Math.floor(clock)}:00 - 2nd`, liveAuto: line ? { line, under: -110, over: -110, book: 'DraftKings', books: 9, t: now } : null, ...x });
    UE.games = [mk(1, 'NCAA', 'Oakland', 'Michigan St', 48, 70, 2, 9, 150.5, 158.5), mk(2, 'WNCAA', 'Florida Gulf Coast', 'South Carolina', 40, 66, 4, 8, 133.5, 142.5, '23'), mk(3, 'NCAA', 'Loyola Marymount', 'San Diego State', 55, 57, 2, 8, 143.5, 151.5, '44'), mk(4, 'NCAA', 'Cent Conn St', 'Boston College', 30, 41, 2, 18, 139.5, 141.5, '2'), mk(5, 'NBA', 'Trail Blazers', 'Timberwolves', 88, 91, 4, 9, 228.5, 233.5, ''), mk(6, 'NCAA', 'UNC Greensboro', 'NC Central', 22, 25, 1, 3, 140.5, null, '16'), mk(7, 'NCAA', 'UT Rio Grande Valley', 'Texas A&M-Corpus Christi', 20, 24, 1, 5, null, 138.5, '25'),
      mk(8, 'NCAA', 'Gonzaga', "Saint Mary's", 0, 0, 0, 20, 151.5, null, '29', { state: 'pre', start: new Date(now + 5e6).toISOString(), detail: '9:00 PM' }), mk(9, 'NCAA', 'Duke', 'Virginia', 61, 58, 2, 0, 131.5, 120.5, '2', { state: 'post', detail: 'Final' })];
    for (let i = 0; i < 40; i++) UE.games.push(mk(100 + i, i % 2 ? 'NCAA' : 'WNCAA', ['Abilene Christian', 'UNC Greensboro', 'Louisiana-Monroe', 'Md Eastern Shore'][i % 4], ['Stephen F. Austin', 'Texas A&M-Corpus Christi', 'Iona', 'South Dakota State'][i % 4], 0, 0, 0, 20, i % 3 ? 140.5 + i : null, null, '16', { state: 'pre', start: new Date(now + 5e6 + i * 6e5).toISOString() }));
    UE.fresh = Object.fromEntries(UE.games.filter(g => g.liveAuto).map(g => [g.id, { at: now, line: g.liveAuto.line }]));
    st.log = [['NCAA:1', 'Oakland @ Michigan St', 159.5, null], ['NCAA:51', 'Alabama A&M @ Mississippi State', 147.5, 1], ['NCAA:52', 'Purdue Fort Wayne @ Wisconsin', 115.5, 0], ['WNCAA:53', 'Grand Canyon @ Arizona State', 130.5, 1]].map(([id, m, line, y]) => ({ id, lg: id.split(':')[0], m, line, price: -110, p: .71, trig: 'blow', at: now - 6e5, el: 31, y, score: 118, ...(y == null ? {} : { fin: y ? line - 7.5 : line + 4.5 }) }));
    renderUE(); });
  await page.waitForTimeout(400);
  const probe = root => page.evaluate(sel => { const R = document.querySelector(sel); if (!R) return ['missing ' + sel]; const out = [], rr = R.getBoundingClientRect(), vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways ' + document.documentElement.scrollWidth);
    for (const e of R.querySelectorAll('*')) { if (!vis(e) || e.closest('svg')) continue; const b = e.getBoundingClientRect(), n = e.className?.toString().split(' ')[0] || e.tagName, own = [...e.childNodes].some(c => c.nodeType === 3 && c.data.trim());
      let p = e.parentElement, scr = false; while (p && p !== R.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) { scr = true; break; } p = p.parentElement; }
      if (scr) { if (b.right > innerWidth + 1) out.push(`hidden in a sideways strip: ${n} "${e.textContent.trim().slice(0, 18)}"`); continue; }
      if (b.width && (b.right > Math.min(innerWidth, rr.right) + 1 || b.left < rr.left - 1)) out.push(`outside: ${n} "${e.textContent.trim().slice(0, 24)}" ${Math.round(b.left)}-${Math.round(b.right)}`);
      if (own && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`cut: ${n} "${e.textContent.trim().slice(0, 28)}" ${e.clientWidth}/${e.scrollWidth}`);
      if (e.tagName === 'BUTTON' && innerWidth < 700 && b.height < 36) out.push(`small tap: ${n} "${(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 16)}" ${Math.round(b.width)}x${Math.round(b.height)}`); }
    return [...new Set(out)]; }, root);
  // the real trap text that broke the page on Dec 29 2026: one long tag
  await page.evaluate(() => { const c = document.querySelector('.ue-list .ue-chip'); if (c) c.textContent = 'ZERO BUFFER: cushion −12.4 < 5 · Lower-tier: blowout rule off, needs a +12 spike before it can trigger'; document.querySelector('#view-ue .uep-dd')?.setAttribute('open', ''); });
  let P = await probe('#view-ue'); console.log(`== ${W} page: ${await page.evaluate(() => UE.games.map(g => ueEval(g).status).join(','))} view ${await page.evaluate(() => APP.view)}`); P.forEach(x => console.log('  ', x)); bad += P.length;
  await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: `/tmp/uel_${TAG}_${W}.png`, fullPage: true });
  await page.evaluate(() => { UE.open = UE.games[0].id; renderUE(); }); await page.waitForTimeout(500); P = await probe('.ue-drawer'); P.forEach(x => console.log('   panel', x)); bad += P.length; await page.screenshot({ path: `/tmp/ued_${TAG}_${W}.png` });
  if (errors.length) { bad++; console.log('errors', errors.slice(0, 3)); } await browser.close(); }
console.log(bad ? 'FOUND ' + bad : 'uelayout ok'); process.exit(bad ? 1 : 0); })();
