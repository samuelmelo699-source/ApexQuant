// OverEdge: the admin card and CSV on a real log. LOG=<downloaded csv>; the page must agree with the file's own numbers
const fs = require('fs'), open = require('./base.cjs');
(async () => {
  const [h, ...L] = fs.readFileSync(process.env.LOG, 'utf8').replace(/^\ufeff/, '').trim().split('\n').map(l => l.slice(1, -1).split('","')), N = v => v === '' || v == null ? null : +v, ck = [];
  for (const r of L) { const o = Object.fromEntries(h.map((k, i) => [k, r[i].replace(/"$/, '')])), cp = { halftime: 'ht', '10:00 left': '10', '4:00 left': '4' }[o.checkpoint];
    ck.push({ id: `${o.league}:${o.date_et}${o.matchup}|${cp}`.replace(/2026-12-2\d(?=.*AM)/, ''), lg: o.league, m: o.matchup, cp, at: Date.parse(`${o.date_et} ${o.time_et} GMT-0500`), mg: N(o.lead), line: N(o.live_total), un: N(o.under_price), pre: N(o.pregame_total), mt: N(o.model_total), fin: N(o.final), y: o.result_vs_live === 'OVER' ? 1 : o.result_vs_live === 'UNDER' ? 0 : null, po: N(o.over_chance), dl: N(o.live_minus_pre), sg: o.signals, bl: N(o.blowout), ov: o.over_price_logged === '1' ? N(o.over_price) : null, oev: 1, w: 0 }); }
  for (const w of [390, 1280]) { const { page, browser, errors } = await open(w);
    const r = await page.evaluate(d => { document.body.classList.add('adm'); UE.ckAll = d; const el = document.createElement('div'); el.id = 'oet'; el.innerHTML = ueCheckHtml(); el.querySelector('details').open = true; for (const e of [...document.body.children]) if (!/SCRIPT|STYLE/.test(e.tagName)) e.style.setProperty('display', 'none', 'important'); document.documentElement.append(el); el.style.cssText = 'position:absolute;left:0;top:0;width:100%;z-index:99;background:#0b0d12;padding:12px;box-sizing:border-box'; return el.innerText.split('\n').filter(l => /one bet per game|^OverEdge v3\b|Retired/.test(l)); }, ck);
    console.log(w, r, errors); await page.locator('#oet').screenshot({ path: `/tmp/oe_${w}.png` }); await browser.close(); }
})();
